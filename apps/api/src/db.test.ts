import { afterAll, describe, expect, test } from "vitest";
import { db, recordDelivery, upsertTenant } from "./db";

// Needs the compose Postgres; skipped when DATABASE_URL isn't set (e.g. CI for now).
describe.skipIf(!process.env.DATABASE_URL)("db", () => {
  afterAll(() => db().end());

  test("recordDelivery: first is new, the same id again is a duplicate", async () => {
    const id = crypto.randomUUID();
    expect(await recordDelivery(id, "ping", null)).toBe(true);
    expect(await recordDelivery(id, "ping", null)).toBe(false);
  });

  test("upsertTenant: inserts, then updates the same installation", async () => {
    const id = Math.floor(Math.random() * 1e9);
    await upsertTenant(id, "old-name", "User");
    await upsertTenant(id, "new-name", "Organization");

    const rows = await db()`
      SELECT account_login, account_type FROM tenants WHERE installation_id = ${id}
    `;
    expect(rows).toEqual([{ account_login: "new-name", account_type: "Organization" }]);
    await db()`DELETE FROM tenants WHERE installation_id = ${id}`;
  });
});
