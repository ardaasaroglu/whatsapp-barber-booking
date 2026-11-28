import type { Sql } from "./db";

/**
 * Numbered migrations. Each runs once per database, in order: on the first request after a deploy,
 * in local development and tests, and from `npm run db:migrate`. A released migration is never
 * edited; a change to the schema is a new migration at the end of the list.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial schema",
    // The schema as it stood before migrations were numbered. Every statement is IF NOT EXISTS,
    // so a database created back then passes through unchanged and is simply recorded as version 1.
    sql: `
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
`,
  },
  {
    version: 2,
    name: "rate limits, message kinds",
    sql: `
-- One counter per key and time window: sign-in tries per client and per day, bot replies per customer per month.
CREATE TABLE IF NOT EXISTS rate_limits (
  key VARCHAR(160) PRIMARY KEY,
  hits INT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_expires ON rate_limits (expires_at);

-- Replaced by rate_limits.
DROP TABLE IF EXISTS login_failures;

-- Echoes of the barber's own messages are recorded too (so a retry is skipped), but they are not customer messages.
ALTER TABLE wa_processed_messages ADD COLUMN IF NOT EXISTS kind VARCHAR(10) NOT NULL DEFAULT 'message';
`,
  },
];

/** Any constant works, as long as every instance of the app uses the same one. */
const MIGRATION_LOCK = 7_310_428;

/** Applies the migrations this database has not had yet and returns their versions. */
export async function migrate(run: Sql, migrations: Migration[] = MIGRATIONS): Promise<number[]> {
  const current = await schemaVersion(run);
  const applied: number[] = [];
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    await run(guarded(migration));
    applied.push(migration.version);
  }
  return applied;
}

/** The newest applied version, or 0 on a database that has never been migrated. One cheap query. */
export async function schemaVersion(run: Sql): Promise<number> {
  try {
    const [row] = await run("SELECT COALESCE(MAX(version), 0)::int AS v FROM schema_migrations");
    return Number(row?.v ?? 0);
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "42P01") return 0; // undefined_table
    throw error;
  }
}

/**
 * A migration as one statement, so it runs in a single transaction on any driver, Neon over HTTP
 * included: take a lock, check the version again, apply, record. A failure rolls all of it back.
 * Two instances starting at the same moment queue on the lock, and the second finds the work done.
 */
function guarded(m: Migration): string {
  if (m.sql.includes("$migration$")) throw new Error(`Migration ${m.version} must not contain $migration$`);
  return `DO $migration$
BEGIN
  PERFORM pg_advisory_xact_lock(${MIGRATION_LOCK});
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version INT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = ${Math.trunc(m.version)}) THEN
${m.sql}
    INSERT INTO schema_migrations (version, name) VALUES (${Math.trunc(m.version)}, '${m.name.replace(/'/g, "''")}');
  END IF;
END
$migration$`;
}
