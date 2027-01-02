import { beforeEach, describe, expect, test, vi } from "vitest";
import { deleteTenant, upsertTenant } from "./db";
import { handleEvent, verifySignature } from "./github";

vi.mock("./db", () => ({ upsertTenant: vi.fn(), deleteTenant: vi.fn() }));

// Test vector from GitHub's "Validating webhook deliveries" docs.
const secret = "It's a Secret to Everybody";
const body = "Hello, World!";
const valid = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17";

describe("verifySignature", () => {
  test("accepts GitHub's signature", async () => {
    expect(await verifySignature(secret, body, valid)).toBe(true);
  });

  test("rejects a tampered body", async () => {
    expect(await verifySignature(secret, "Hello, World?", valid)).toBe(false);
  });

  test("rejects the wrong secret", async () => {
    expect(await verifySignature("wrong", body, valid)).toBe(false);
  });

  test("rejects a missing or malformed header", async () => {
    expect(await verifySignature(secret, body, "")).toBe(false);
    expect(await verifySignature(secret, body, "sha1=abc")).toBe(false);
  });
});

describe("handleEvent", () => {
  const installation = { id: 7, account: { login: "acme", type: "Organization" } };

  beforeEach(() => vi.clearAllMocks());

  test("installation.created upserts the tenant", async () => {
    await handleEvent("installation", { action: "created", installation });
    expect(upsertTenant).toHaveBeenCalledWith(7, "acme", "Organization");
  });

  test("installation.deleted removes the tenant", async () => {
    await handleEvent("installation", { action: "deleted", installation });
    expect(deleteTenant).toHaveBeenCalledWith(7);
  });

  test("other events don't touch tenants", async () => {
    await handleEvent("push", { installation });
    expect(upsertTenant).not.toHaveBeenCalled();
    expect(deleteTenant).not.toHaveBeenCalled();
  });
});
