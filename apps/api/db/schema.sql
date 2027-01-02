-- One row per GitHub App installation. installation_id is the tenant key
-- that every other table references.
CREATE TABLE IF NOT EXISTS tenants (
  installation_id BIGINT PRIMARY KEY,
  account_login   TEXT        NOT NULL,
  account_type    TEXT        NOT NULL CHECK (account_type IN ('Organization', 'User')),
  suspended_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Idempotency: GitHub can redeliver the same webhook (retries, manual
-- redeliver). X-GitHub-Delivery is unique per delivery, so a duplicate
-- insert fails and we skip the event.
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  delivery_id     UUID PRIMARY KEY,
  event           TEXT        NOT NULL,
  installation_id BIGINT,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
