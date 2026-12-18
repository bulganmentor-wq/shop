import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";

/**
 * In-memory Postgres with the real migrations applied, for logic tests that must
 * not touch the Neon database. neon_auth.user is a minimal stand-in (Neon Auth
 * owns that table in real projects; our migrations never create it).
 */
export async function testDb() {
  const client = new PGlite({ extensions: { pg_trgm } });
  await client.exec(
    `create schema neon_auth; create table neon_auth."user"(id uuid primary key, name text, email text not null, role text, "createdAt" timestamptz default now());`,
  );
  const dir = join(process.cwd(), "src/db/migrations");
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(join(dir, f), "utf8").split("--> statement-breakpoint")) {
      if (stmt.trim()) await client.exec(stmt);
    }
  }
  return { client, db: drizzle({ client }) };
}
