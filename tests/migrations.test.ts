import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import type { Sql } from "@/server/db";
import { MIGRATIONS, migrate, schemaVersion, type Migration } from "@/server/schema";

async function database(): Promise<{ db: PGlite; run: Sql }> {
  const db = new PGlite();
  return { db, run: async (text, params = []) => (await db.query<Record<string, unknown>>(text, params)).rows };
}

const tables = async (run: Sql) =>
  (await run("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).map((r) => String(r.t));

const LATEST = MIGRATIONS.at(-1)!.version;

describe("migrations", () => {
  it("build a fresh database, then do nothing the second time", async () => {
    const { run } = await database();
    expect(await schemaVersion(run)).toBe(0);
    expect(await migrate(run)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(await migrate(run)).toEqual([]);
    expect(await schemaVersion(run)).toBe(LATEST);
    expect(await tables(run)).toEqual([
      "app_log",
      "appointments",
      "rate_limits",
      "schema_migrations",
      "shop_closures",
      "shop_settings",
      "wa_contacts",
      "wa_processed_messages",
    ]);
  });

  it("upgrade a database created before migrations were numbered, keeping its data", async () => {
    const { db, run } = await database();
    await db.exec(MIGRATIONS[0].sql); // what production ran until now, without the version table
    await run("INSERT INTO appointments (start_time, customer_name, source) VALUES ('2026-12-01T08:00:00Z', 'Kerem', 'BARBER')");
    await run("INSERT INTO wa_processed_messages (message_id) VALUES ('wamid.old')");
    await run("INSERT INTO login_failures DEFAULT VALUES");

    expect(await migrate(run)).toEqual(MIGRATIONS.map((m) => m.version));
    expect((await run("SELECT customer_name FROM appointments"))[0]).toEqual({ customer_name: "Kerem" });
    expect((await run("SELECT kind FROM wa_processed_messages"))[0]).toEqual({ kind: "message" });
    expect(await tables(run)).not.toContain("login_failures");
  });

  it("apply each version once when two instances start together", async () => {
    const { run } = await database();
    await Promise.all([migrate(run), migrate(run), migrate(run)]);
    const rows = await run("SELECT version FROM schema_migrations ORDER BY version");
    expect(rows.map((r) => r.version)).toEqual(MIGRATIONS.map((m) => m.version));
  });

  it("roll a failed migration back completely", async () => {
    const { run } = await database();
    const broken: Migration = {
      version: LATEST + 1,
      name: "broken",
      sql: "CREATE TABLE half_done (id INT);\nSELECT no_such_column FROM shop_settings;",
    };
    await expect(migrate(run, [...MIGRATIONS, broken])).rejects.toThrow();
    expect(await schemaVersion(run)).toBe(LATEST);
    expect(await tables(run)).not.toContain("half_done");
  });
});
