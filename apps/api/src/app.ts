import { Hono } from "hono";
import { env } from "hono/adapter";
import { recordDelivery } from "./db";
import { handleEvent, verifySignature, type WebhookPayload } from "./github";

type Env = { GITHUB_WEBHOOK_SECRET?: string };

// Runtime-agnostic app: Node (server.ts) and Cloudflare Workers both import this.
export const app = new Hono();

app.get("/health", (c) => c.json({ status: "ok" }));

app.post("/webhooks/github", async (c) => {
  const secret = env<Env>(c).GITHUB_WEBHOOK_SECRET;
  if (!secret) return c.json({ error: "webhook secret not configured" }, 500);

  // Raw text, not parsed JSON: the HMAC is over the exact bytes GitHub sent.
  const body = await c.req.text();
  const signature = c.req.header("x-hub-signature-256") ?? "";
  if (!(await verifySignature(secret, body, signature))) {
    return c.json({ error: "invalid signature" }, 401);
  }

  const deliveryId = c.req.header("x-github-delivery");
  const event = c.req.header("x-github-event");
  if (!deliveryId || !event) return c.json({ error: "missing GitHub headers" }, 400);

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(body) as typeof payload;
  } catch {
    return c.json({ error: "invalid JSON" }, 400);
  }

  // GitHub retries and redelivers; process each delivery only once.
  const isNew = await recordDelivery(deliveryId, event, payload.installation?.id ?? null);
  if (!isNew) return c.json({ status: "duplicate" }, 200);

  console.log(`github event: ${event} (${deliveryId})`);
  await handleEvent(event, payload);
  return c.body(null, 202);
});
