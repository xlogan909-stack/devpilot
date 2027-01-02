import { deleteTenant, upsertTenant } from "./db";

const encoder = new TextEncoder();

/** Checks GitHub's `X-Hub-Signature-256` header: "sha256=" + hex HMAC-SHA256 of the raw body. */
export async function verifySignature(
  secret: string,
  body: string,
  signature: string,
): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  const hex = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(`sha256=${hex}`, signature);
}

// `===` stops at the first wrong char, so response time leaks how much matched.
// This always walks the full string.
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type WebhookPayload = {
  action?: string;
  installation?: { id: number; account?: { login: string; type: string } };
};

/** Routes a verified, de-duplicated GitHub event to its handler. */
export async function handleEvent(event: string, payload: WebhookPayload): Promise<void> {
  const inst = payload.installation;
  if (event !== "installation" || !inst) return;

  if (payload.action === "created" && inst.account) {
    await upsertTenant(inst.id, inst.account.login, inst.account.type);
  } else if (payload.action === "deleted") {
    await deleteTenant(inst.id);
  }
}
