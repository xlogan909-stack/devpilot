import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { app } from "./app";
import { recordDelivery } from "./db";

// No real DB here; db.test.ts covers the SQL.
vi.mock("./db", () => ({
  recordDelivery: vi.fn(),
  upsertTenant: vi.fn(),
  deleteTenant: vi.fn(),
}));

const secret = "test-secret";
const body = JSON.stringify({ installation: { id: 42 } });

async function sign(payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return "sha256=" + Buffer.from(mac).toString("hex");
}

function post(headers: Record<string, string>) {
  return app.request("/webhooks/github", {
    method: "POST",
    body,
    headers: { "x-github-event": "ping", "x-github-delivery": "d-1", ...headers },
  });
}

describe("POST /webhooks/github", () => {
  beforeAll(() => {
    process.env.GITHUB_WEBHOOK_SECRET = secret;
  });
  beforeEach(() => {
    vi.mocked(recordDelivery).mockReset();
  });

  test("202 for a new, valid delivery", async () => {
    vi.mocked(recordDelivery).mockResolvedValue(true);
    const res = await post({ "x-hub-signature-256": await sign(body) });
    expect(res.status).toBe(202);
    expect(recordDelivery).toHaveBeenCalledWith("d-1", "ping", 42);
  });

  test("200 and skip for a duplicate delivery", async () => {
    vi.mocked(recordDelivery).mockResolvedValue(false);
    const res = await post({ "x-hub-signature-256": await sign(body) });
    expect(res.status).toBe(200);
  });

  test("401 for a wrong or missing signature, without touching the DB", async () => {
    expect((await post({ "x-hub-signature-256": "sha256=bad" })).status).toBe(401);
    expect((await post({})).status).toBe(401);
    expect(recordDelivery).not.toHaveBeenCalled();
  });

  test("400 when the delivery id header is missing", async () => {
    const res = await post({ "x-hub-signature-256": await sign(body), "x-github-delivery": "" });
    expect(res.status).toBe(400);
  });
});
