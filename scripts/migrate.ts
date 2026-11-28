/**
 * Applies pending migrations on Neon by hand. The app does the same on its first request after a
 * deploy, so this is optional. Safe to run more than once.
 *   DATABASE_URL=... npm run db:migrate      (or put DATABASE_URL in .env.local)
 */
import { neon } from "@neondatabase/serverless";
import { migrate, schemaVersion } from "../src/server/schema.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy it from the Neon console into .env.local.");
  process.exit(1);
}

const sql = neon(url);
const run = (text: string, params: unknown[] = []) => sql.query(text, params) as Promise<Record<string, unknown>[]>;
const applied = await migrate(run);
const version = await schemaVersion(run);
console.log(applied.length ? `Applied migrations ${applied.join(", ")}. Schema version ${version}.` : `Schema is up to date (version ${version}).`);
