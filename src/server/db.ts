import { mkdirSync } from "node:fs";
import { SCHEMA_MARKER_TABLE, SCHEMA_SQL, SCHEMA_STATEMENTS } from "./schema";

/** A parameterized query: SQL text with $1, $2 ... placeholders. Returns rows. */
export type Sql = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

let sqlPromise: Promise<Sql> | undefined;

/**
 * Neon (serverless Postgres over HTTP) when DATABASE_URL is set.
 * Otherwise, in development only, PGlite: real Postgres compiled to WebAssembly, stored in ./.data,
 * so `npm run dev` works with zero setup.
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
    await ensureSchema(run);
    return run;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set. Add your Neon connection string to the environment.");
  }
  const db = await localDatabase();
  return async (text, params = []) => (await db.query<Record<string, unknown>>(text, params)).rows;
}

/**
 * Creates the tables on a fresh database, so a deploy needs no manual migration step.
 * One cheap query per cold start once the schema exists. (npm run db:migrate does the same by hand.)
 */
async function ensureSchema(run: Sql) {
  const ready = async () => Boolean((await run(`SELECT to_regclass('${SCHEMA_MARKER_TABLE}') IS NOT NULL AS ready`))[0]?.ready);
  if (await ready()) return;
  try {
    for (const statement of SCHEMA_STATEMENTS) await run(statement);
  } catch (error) {
    if (!(await ready())) throw error; // another instance may have migrated at the same moment
  }
}

type PGliteInstance = import("@electric-sql/pglite").PGlite;
const globalForDb = globalThis as typeof globalThis & { __pglite?: Promise<PGliteInstance> };

function localDatabase(): Promise<PGliteInstance> {
  globalForDb.__pglite ??= (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const dir = process.env.PGLITE_DIR || "./.data/pglite";
    mkdirSync(dir, { recursive: true });
    const db = new PGlite(dir);
    await db.waitReady;
    await db.exec(SCHEMA_SQL);
    return db;
  })().catch((error: unknown) => {
    globalForDb.__pglite = undefined;
    throw error;
  });
  return globalForDb.__pglite;
}
