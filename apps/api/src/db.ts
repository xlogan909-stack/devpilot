import postgres from "postgres";

let client: postgres.Sql | undefined;

// Lazy, so importing this file never opens a connection (tests, Workers).
export function db(): postgres.Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = postgres(url);
  }
  return client;
}

/** Saves a webhook delivery. Returns false if GitHub already sent this one. */
export async function recordDelivery(
  deliveryId: string,
  event: string,
  installationId: number | null,
): Promise<boolean> {
  const rows = await db()`
    INSERT INTO webhook_deliveries (delivery_id, event, installation_id)
    VALUES (${deliveryId}, ${event}, ${installationId})
    ON CONFLICT (delivery_id) DO NOTHING
    RETURNING delivery_id
  `;
  return rows.length === 1;
}

/** Creates the tenant for an installation, or refreshes its account details. */
export async function upsertTenant(
  installationId: number,
  accountLogin: string,
  accountType: string,
): Promise<void> {
  await db()`
    INSERT INTO tenants (installation_id, account_login, account_type)
    VALUES (${installationId}, ${accountLogin}, ${accountType})
    ON CONFLICT (installation_id) DO UPDATE SET
      account_login = EXCLUDED.account_login,
      account_type  = EXCLUDED.account_type,
      updated_at    = now()
  `;
}

/** Uninstall = forget the tenant (privacy: keep nothing we no longer need). */
export async function deleteTenant(installationId: number): Promise<void> {
  await db()`DELETE FROM tenants WHERE installation_id = ${installationId}`;
}
