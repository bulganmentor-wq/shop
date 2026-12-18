/**
 * Deterministic seed for Maison.
 *
 *   npm run db:seed            # refuses if the catalog already has data
 *   npm run db:seed -- --reset # truncates app tables (never neon_auth) and reseeds
 *
 * - Fixed PRNG seed → identical rows on every run. Order dates are relative to the
 *   start of the current UTC day, so two runs on the same day are byte-identical.
 * - Order history is skipped in production (PDF §12) and uses @example.com emails.
 */
import { config } from "dotenv";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as s from "../src/db/schema";
import { DELIVERY, FREE_SHIPPING_THRESHOLD_MNT, UB_DISTRICTS } from "../src/lib/constants";
import { SEED_CATEGORIES, SEED_PRODUCTS, SEED_REVIEW_TEXTS, SEED_REVIEWERS } from "./seed-data";

config({ path: ".env.local" });
neonConfig.webSocketConstructor = ws;

const RESET = process.argv.includes("--reset");
const IS_PROD = process.env.VERCEL_ENV === "production" || process.env.SEED_ENV === "production";
const SEED = 20261218;
const HISTORY_DAYS = 90;
const ORDER_COUNT = 72;

/** mulberry32: small deterministic PRNG. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = prng(SEED);
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];

const placeholder = (text: string, w = 800, h = 1000) =>
  `https://placehold.co/${w}x${h}/e8dfd3/3b2f27/png?text=${encodeURIComponent(text)}`;

const APP_TABLES = [
  "emails",
  "rate_limits",
  "ai_usage",
  "ebarimt_receipts",
  "refunds",
  "payment_events",
  "payments",
  "order_events",
  "order_items",
  "orders",
  "reviews",
  "wishlist_items",
  "cart_items",
  "carts",
  "product_media",
  "product_variants",
  "products",
  "categories",
];

async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL тохируулаагүй байна (.env.local)");
  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool, schema: s });

  try {
    if (RESET) {
      // Only app tables in `public`; neon_auth is never touched.
      await db.execute(sql.raw(`TRUNCATE ${APP_TABLES.map((t) => `"public"."${t}"`).join(", ")} RESTART IDENTITY CASCADE`));
      console.log("✓ app tables truncated");
    } else {
      const [{ n }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from categories`)).rows;
      if (n > 0) throw new Error("Каталог аль хэдийн байна. Дахин seed хийх бол --reset ашиглана уу.");
    }

    await db.transaction(async (tx) => {
      // Categories
      const cats = await tx
        .insert(s.categories)
        .values(
          SEED_CATEGORIES.map((c, i) => ({
            slug: c.slug,
            name: c.name,
            description: c.description,
            imageUrl: placeholder(c.name, 1200, 900),
            position: i,
          })),
        )
        .returning({ id: s.categories.id, slug: s.categories.slug });
      const catId = new Map(cats.map((c) => [c.slug, c.id]));

      // Products, variants, media
      const variantRows: { id: number; productId: number; sku: string; priceMnt: number; color: string | null; size: string | null; stock: number }[] = [];
      const productRows: { id: number; slug: string; name: string }[] = [];
      for (const [i, p] of SEED_PRODUCTS.entries()) {
        const [prod] = await tx
          .insert(s.products)
          .values({
            slug: p.slug,
            name: p.name,
            description: p.description,
            highlights: p.highlights,
            categoryId: catId.get(p.category)!,
            tags: p.tags,
            specs: p.specs,
            colors: p.colors.map((c) => ({ ...c, image: placeholder(`${p.name} · ${c.name}`) })),
            status: "active",
            position: p.featured ? i : 100 + i,
            seoTitle: p.name,
            seoDescription: p.description.slice(0, 155),
          })
          .returning({ id: s.products.id, slug: s.products.slug, name: s.products.name });
        productRows.push(prod);

        const skuBase = p.slug.split("-").map((w) => w[0]).join("").toUpperCase();
        const vs = await tx
          .insert(s.productVariants)
          .values(
            p.variants.map((v, j) => ({
              productId: prod.id,
              sku: [skuBase, v.color?.slice(0, 3).toUpperCase(), v.size].filter(Boolean).join("-") || `${skuBase}-${j}`,
              color: v.color ?? null,
              size: v.size ?? null,
              priceMnt: v.priceMnt,
              compareAtMnt: v.compareAtMnt ?? null,
              stock: v.stock,
              position: j,
            })),
          )
          .returning({
            id: s.productVariants.id,
            productId: s.productVariants.productId,
            sku: s.productVariants.sku,
            priceMnt: s.productVariants.priceMnt,
            color: s.productVariants.color,
            size: s.productVariants.size,
            stock: s.productVariants.stock,
          });
        variantRows.push(...vs);

        await tx.insert(s.productMedia).values(
          [1, 2, 3].map((n) => ({
            productId: prod.id,
            type: "image" as const,
            url: placeholder(`${p.name} ${n}`),
            alt: `${p.name} — зураг ${n}`,
            position: n - 1,
          })),
        );
      }
      console.log(`✓ ${cats.length} categories, ${productRows.length} products, ${variantRows.length} variants`);

      // Reviews: 3–6 per product, then recompute rating aggregates.
      let reviewCount = 0;
      for (const prod of productRows) {
        const n = int(3, 6);
        const authors = [...SEED_REVIEWERS].sort(() => rand() - 0.5).slice(0, n);
        await tx.insert(s.reviews).values(
          authors.map((authorName) => {
            const r = pick(SEED_REVIEW_TEXTS);
            return { productId: prod.id, userId: null, authorName, rating: r.rating, title: r.title, body: r.body };
          }),
        );
        reviewCount += n;
      }
      await tx.execute(sql`
        update products p set
          rating_avg = coalesce(r.avg, 0),
          rating_count = coalesce(r.cnt, 0)
        from (select product_id, round(avg(rating)::numeric, 2) as avg, count(*)::int as cnt from reviews group by product_id) r
        where r.product_id = p.id`);
      console.log(`✓ ${reviewCount} reviews (sample content)`);

      // Order history (~90 days). Never in production.
      if (IS_PROD) {
        console.log("• production: order history skipped");
        return;
      }
      const dayStart = new Date();
      dayStart.setUTCHours(0, 0, 0, 0);
      const purchasable = variantRows.filter((v) => v.stock > 0);

      for (let k = 0; k < ORDER_COUNT; k++) {
        const daysAgo = int(0, HISTORY_DAYS - 1);
        const createdAt = new Date(dayStart.getTime() - daysAgo * 86_400_000 + int(8, 21) * 3_600_000);
        const lines = Array.from({ length: int(1, 3) }, () => ({ v: pick(purchasable), qty: int(1, 2) }));
        const merged = [...new Map(lines.map((l) => [l.v.id, l])).values()];
        const subtotal = merged.reduce((a, l) => a + l.v.priceMnt * l.qty, 0);
        const method = rand() < 0.75 ? "standard" : "express";
        const shipping = subtotal >= FREE_SHIPPING_THRESHOLD_MNT ? 0 : DELIVERY[method].priceMnt;
        const total = subtotal + shipping;
        // Older orders are further along the fulfilment pipeline.
        const status: s.OrderStatus =
          daysAgo > 10 ? (rand() < 0.06 ? "refunded" : "delivered") : daysAgo > 4 ? "shipped" : daysAgo > 1 ? "processing" : "paid";
        const n = k + 1;

        const [order] = await tx
          .insert(s.orders)
          .values({
            userId: null,
            email: `customer${n}@example.com`,
            phone: `99${String(100000 + n).slice(-6)}`,
            status,
            subtotalMnt: subtotal,
            shippingMnt: shipping,
            taxMnt: Math.round((total * 10) / 110),
            totalMnt: total,
            refundedMnt: status === "refunded" ? total : 0,
            deliveryMethod: method,
            shippingAddress: {
              name: pick(SEED_REVIEWERS).replace(/ .\.$/, ""),
              phone: `99${String(100000 + n).slice(-6)}`,
              district: pick(UB_DISTRICTS),
              khoroo: `${int(1, 20)}-р хороо`,
              detail: `${int(1, 120)}-р байр, ${int(1, 90)} тоот`,
            },
            carrier: ["shipped", "delivered", "refunded"].includes(status) ? "Maison хүргэлт" : null,
            trackingNumber: ["shipped", "delivered", "refunded"].includes(status) ? `MSN${100000 + n}` : null,
            isSeed: true,
            paidAt: createdAt,
            createdAt,
            updatedAt: createdAt,
          })
          .returning({ id: s.orders.id });

        const prodById = new Map(productRows.map((p) => [p.id, p]));
        await tx.insert(s.orderItems).values(
          merged.map((l) => {
            const p = prodById.get(l.v.productId)!;
            return {
              orderId: order.id,
              productId: p.id,
              variantId: l.v.id,
              productSlug: p.slug,
              name: p.name,
              sku: l.v.sku,
              options: { color: l.v.color, size: l.v.size },
              imageUrl: placeholder(p.name),
              unitPriceMnt: l.v.priceMnt,
              qty: l.qty,
            };
          }),
        );
        await tx.insert(s.payments).values({
          orderId: order.id,
          invoiceId: `seed-inv-${order.id}`,
          idempotencyKey: `order-${order.id}-1`,
          amountMnt: total,
          status: "paid",
          paidAt: createdAt,
          createdAt,
        });
        await tx.insert(s.orderEvents).values([
          { orderId: order.id, status: "pending", type: "order.created", actor: "customer", createdAt },
          { orderId: order.id, status: "paid", type: "payment.confirmed", actor: "verify", createdAt },
        ]);
        if (status === "refunded") {
          await tx.insert(s.refunds).values({
            orderId: order.id,
            amountMnt: total,
            reason: "Жишээ буцаалт (seed)",
            bankReference: `SEED-REF-${order.id}`,
            createdBy: "00000000-0000-0000-0000-000000000000",
            createdAt,
          });
        }
      }
      console.log(`✓ ${ORDER_COUNT} sample orders over ${HISTORY_DAYS} days (@example.com, is_seed=true)`);
    });
    console.log("Seed дууслаа.");
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
