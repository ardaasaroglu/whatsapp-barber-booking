/**
 * Postgres schema. Idempotent: safe to run on every deploy.
 * Runs on Neon in production (npm run db:migrate) and on PGlite locally (automatic).
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS shop_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  open_time VARCHAR(5) NOT NULL DEFAULT '09:00',
  close_time VARCHAR(5) NOT NULL DEFAULT '20:00',
  closed_weekdays INT[] NOT NULL DEFAULT '{0}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS shop_closures (
  closed_date DATE PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  start_time TIMESTAMPTZ NOT NULL,
  customer_name VARCHAR(100) NOT NULL DEFAULT '',
  customer_phone VARCHAR(25),
  wa_sender_id VARCHAR(64),
  type VARCHAR(20) NOT NULL DEFAULT 'BOOKING' CHECK (type IN ('BOOKING', 'BLOCKED')),
  source VARCHAR(20) NOT NULL CHECK (source IN ('WHATSAPP', 'BARBER')),
  status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_confirmed_slot
  ON appointments (start_time) WHERE status = 'CONFIRMED';

CREATE INDEX IF NOT EXISTS idx_appointments_sender
  ON appointments (wa_sender_id) WHERE status = 'CONFIRMED';

CREATE TABLE IF NOT EXISTS wa_contacts (
  sender_id VARCHAR(64) PRIMARY KEY,
  phone VARCHAR(25),
  name VARCHAR(100),
  last_inbound_at TIMESTAMPTZ,
  paused_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_contacts_phone ON wa_contacts (phone);

CREATE TABLE IF NOT EXISTS wa_processed_messages (
  message_id VARCHAR(128) PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS login_failures (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_log (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  kind VARCHAR(20) NOT NULL,
  detail VARCHAR(300)
);

CREATE INDEX IF NOT EXISTS idx_app_log_kind_at ON app_log (kind, at);
`;

/** The newest table: a database without it gets the whole (idempotent) schema on the next cold start. */
export const SCHEMA_MARKER_TABLE = "public.app_log";

/** One statement per entry, for drivers that run a single statement per call. */
export const SCHEMA_STATEMENTS = SCHEMA_SQL.split(/;\s*\n/)
  .map((s) => s.trim())
  .filter(Boolean);
