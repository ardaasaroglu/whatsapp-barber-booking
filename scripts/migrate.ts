/**
 * Creates or updates the tables on Neon. Safe to run more than once.
 *   DATABASE_URL=... npm run db:migrate      (or put DATABASE_URL in .env.local)
 */
import { neon } from "@neondatabase/serverless";
import { SCHEMA_STATEMENTS } from "../src/server/schema.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy it from the Neon console into .env.local.");
  process.exit(1);
}

const sql = neon(url);
for (const statement of SCHEMA_STATEMENTS) await sql.query(statement);
console.log(`Schema is up to date (${SCHEMA_STATEMENTS.length} statements).`);
