/**
 * Read-only database check: schemas, tables, applied migrations, and a content
 * fingerprint of the seeded tables (to prove the seed is deterministic).
 *
 *   npx tsx scripts/db-check.ts
 */
import { createHash } from "node:crypto";
import { config } from "dotenv";
import { neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";

config({ path: ".env.local" });
neonConfig.webSocketConstructor = ws;

// Columns that legitimately differ between runs are excluded from the fingerprint.
const FINGERPRINT: Record<string, string> = {
  categories: "select slug, name, position from categories order by id",
  products: "select id, slug, name, category_id, rating_avg, rating_count, position from products order by id",
  product_variants: "select id, product_id, sku, color, size, price_mnt, stock from product_variants order by id",
  reviews: "select product_id, author_name, rating, title from reviews order by id",
  orders:
    "select id, status, subtotal_mnt, shipping_mnt, total_mnt, refunded_mnt, delivery_method, shipping_address, created_at::date from orders order by id",
  order_items: "select order_id, variant_id, unit_price_mnt, qty from order_items order by id",
  payments: "select order_id, invoice_id, amount_mnt, status from payments order by id",
};

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
  const q = async (s: string) => (await pool.query(s)).rows;
  try {
    const schemas = await q(
      `select schema_name from information_schema.schemata where schema_name not like 'pg\\_%' and schema_name <> 'information_schema' order by 1`,
    );
    console.log("schemas:", schemas.map((r) => r.schema_name).join(", "));
    const tables = await q(`select table_name from information_schema.tables where table_schema='public' order by 1`);
    console.log(`public tables (${tables.length}):`, tables.map((r) => r.table_name).join(", "));
    const migs = await q(`select id, created_at from drizzle.__drizzle_migrations order by id`).catch((e: Error) => e.message);
    console.log("migrations:", Array.isArray(migs) ? `${migs.length} applied` : migs);
    const users = await q(`select count(*)::int n from neon_auth."user"`).catch((e: Error) => [{ n: e.message }]);
    console.log("neon_auth.user rows:", users[0].n);

    const all = createHash("sha256");
    for (const [name, query] of Object.entries(FINGERPRINT)) {
      const rows = await q(query);
      const h = createHash("sha256").update(JSON.stringify(rows)).digest("hex").slice(0, 12);
      all.update(h);
      console.log(`  ${name.padEnd(17)} ${String(rows.length).padStart(4)} rows  ${h}`);
    }
    console.log("fingerprint:", all.digest("hex").slice(0, 16));
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
