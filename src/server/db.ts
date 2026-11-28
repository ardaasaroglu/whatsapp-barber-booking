import { mkdirSync } from "node:fs";
import { migrate } from "./schema";

/** A parameterized query: SQL text with $1, $2 ... placeholders. Returns rows. */
export type Sql = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

let sqlPromise: Promise<Sql> | undefined;

/**
 * Neon (serverless Postgres over HTTP) when DATABASE_URL is set.
 * Otherwise, in development only, PGlite: real Postgres compiled to WebAssembly, stored in ./.data,
 * so `npm run dev` works with zero setup.
 *
 * Either way the schema is migrated before the first query, so a deploy needs no manual step.
 * Once a database is up to date that costs one cheap query per cold start.
 */
export function getSql(): Promise<Sql> {
  sqlPromise ??= createSql().catch((error: unknown) => {
    sqlPromise = undefined; // let the next request retry
    throw error;
  });
  return sqlPromise;
}

async function createSql(): Promise<Sql> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    const run: Sql = (text, params = []) => sql.query(text, params) as Promise<Record<string, unknown>[]>;
    await migrate(run);
    return run;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set. Add your Neon connection string to the environment.");
  }
  return localDatabase();
}

const globalForDb = globalThis as typeof globalThis & { __pglite?: Promise<Sql> };

function localDatabase(): Promise<Sql> {
  globalForDb.__pglite ??= (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.PGLITE_DIR || "./.data/pglite";
    mkdirSync(dir, { recursive: true });
    const db = new PGlite(dir);
    await db.waitReady;
    const run: Sql = async (text, params = []) => (await db.query<Record<string, unknown>>(text, params)).rows;
    await migrate(run);
    return run;
  })().catch((error: unknown) => {
    globalForDb.__pglite = undefined;
    throw error;
  });
  return globalForDb.__pglite;
}
