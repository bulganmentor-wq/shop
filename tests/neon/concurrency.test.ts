/**
 * The mandatory race tests, against a real Postgres (Neon test branch) with a
 * real connection pool — PGlite is single-connection, so it cannot race.
 *
 *   TEST_DATABASE_URL=<neon test branch url> npm run test:neon
 *
 * Wipes all app tables in that database (never neon_auth, except the test users
 * it adds and removes). Refuses to run against the DATABASE_URL host.
 */
import { config } from "dotenv";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

config({ path: ".env.local", quiet: true });
const TEST_URL = process.env.TEST_DATABASE_URL;
const host = (u?: string) => {
  try {
    return u ? new URL(u).host : "";
  } catch {
    return "";
  }
};
if (TEST_URL && host(TEST_URL) === host(process.env.DATABASE_URL)) {
  throw new Error("TEST_DATABASE_URL points at the same host as DATABASE_URL — refusing to wipe it. Use a separate Neon branch.");
}

Object.assign(process.env, {
  DATABASE_URL: TEST_URL ?? "postgres://unused",
  NEXT_PUBLIC_APP_URL: "https://shop.test",
  NEON_AUTH_BASE_URL: "https://auth.test",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(40),
  VERIFY_MN_MODE: "mock",
  VERIFY_MN_CALLBACK_SECRET: "test-callback-secret",
  ADMIN_ALERT_EMAIL: "owner@shop.mn",
  RESEND_API_KEY: "",
});

vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
vi.mock("@/lib/auth/guards", () => ({ getSessionUser: async () => null }));

const { sql } = await import("drizzle-orm");
const { db } = await import("@/db");
const { mockPayInvoice, mockState } = await import("@/lib/verifymn");
const { placeOrder } = await import("@/server/checkout");
const { markPaid, setRetryDelaysForTest } = await import("@/server/payments");
const { consumeCredit } = await import("@/server/ai-credits");
const { recordRefund } = await import("@/server/admin-orders");
const { deliverPendingEmails, setSenderForTest } = await import("@/server/email");

const rows = async <T>(q: ReturnType<typeof sql>) => {
  const r = await db.execute(q);
  return (Array.isArray(r) ? r : (r as unknown as { rows: T[] }).rows) as T[];
};
const N = 8;
const users = Array.from({ length: N }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`);
const ADMIN = "00000000-0000-4000-8000-0000000000ad";
const input = { name: "Бат", phone: "99112233", district: "Сүхбаатар" as const, khoroo: "1-р хороо", detail: "1 тоот", deliveryMethod: "standard" as const, ebarimtType: "citizen" as const };

async function wipe() {
  const tables = await rows<{ t: string }>(sql`select tablename t from pg_tables where schemaname = 'public' and tablename not like '__drizzle%'`);
  if (tables.length) await db.execute(sql.raw(`truncate ${tables.map((x) => `"${x.t}"`).join(", ")} restart identity cascade`));
}

/** Inserts the test users, filling whatever NOT NULL columns Neon Auth's table has. */
async function addUsers() {
  const cols = await rows<{ c: string; type: string }>(sql`
    select column_name c, data_type type from information_schema.columns
    where table_schema = 'neon_auth' and table_name = 'user' and is_nullable = 'NO' and column_default is null
      and column_name not in ('id', 'name', 'email')`);
  for (const id of [...users, ADMIN]) {
    const extra = cols.map((x) => (x.type === "boolean" ? "false" : x.type.startsWith("timestamp") ? "now()" : `'x'`));
    await db.execute(
      sql.raw(
        `insert into neon_auth."user"(id, name, email${cols.map((x) => `, "${x.c}"`).join("")}) values ('${id}', 'Race', 'race-${id.slice(-4)}@shop.mn'${extra.map((v) => `, ${v}`).join("")}) on conflict (id) do nothing`,
      ),
    );
  }
}
async function removeUsers() {
  await db.execute(sql`delete from neon_auth."user" where email like 'race-%@shop.mn'`);
}

async function cartFor(userId: string, variantId: number, qty = 1) {
  const [c] = await rows<{ id: string }>(sql`insert into carts(user_id) values (${userId}::uuid) returning id`);
  await db.execute(sql`insert into cart_items(cart_id, variant_id, qty) values (${c.id}::uuid, ${variantId}, ${qty})`);
  return c.id;
}
const user = (id: string) => ({ id, email: `race-${id.slice(-4)}@shop.mn`, name: "Race", image: null, isAdmin: false });

describe.skipIf(!TEST_URL)("real Postgres races (Neon test branch)", () => {
  beforeAll(async () => {
    setRetryDelaysForTest([0, 0, 0]);
    await wipe();
    await removeUsers();
    await addUsers();
  });
  afterAll(async () => {
    await wipe();
    await removeUsers();
  });
  beforeEach(async () => {
    await wipe();
    const s = mockState();
    s.invoices.clear();
    s.byKey.clear();
    s.failNextCreates = [];
    await db.execute(sql`
      insert into categories(slug, name) values ('c', 'C');
      insert into products(slug, name, category_id, description, brand, status) values ('vase', 'Ваар', 1, 'd', 'Maison', 'active');
      insert into product_variants(product_id, sku, price_mnt, stock) values (1, 'VASE', 68000, 1)`);
  });

  it(`last unit, ${N} buyers at once: exactly one order, stock never negative`, async () => {
    const carts = await Promise.all(users.map((u) => cartFor(u, 1)));
    const results = await Promise.all(users.map((u, i) => placeOrder(user(u), carts[i], input)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const [v] = await rows<{ stock: number }>(sql`select stock from product_variants where id = 1`);
    expect(Number(v.stock)).toBe(0);
    const [o] = await rows<{ n: number }>(sql`select count(*)::int n from orders where status = 'pending'`);
    expect(o.n).toBe(1);
  });

  it("callbacks + polls + cron at once confirm a payment exactly once", async () => {
    const r = await placeOrder(user(users[0]), await cartFor(users[0], 1), input);
    if (!r.ok) throw new Error(r.error);
    const [p] = await rows<{ invoice_id: string }>(sql`select invoice_id from payments where order_id = ${r.orderId}`);
    mockPayInvoice(p.invoice_id);
    const sources = ["callback", "callback", "poll", "poll", "cron", "callback"] as const;
    const out = await Promise.all(sources.map((s) => markPaid(r.orderId, s)));
    expect(out.filter((x) => x.state === "paid")).toHaveLength(1);
    const [e] = await rows<{ n: number }>(sql`select count(*)::int n from order_events where order_id = ${r.orderId} and type = 'paid'`);
    expect(e.n).toBe(1);
    const [m] = await rows<{ n: number }>(sql`select count(*)::int n from emails where type = 'order.confirmation'`);
    expect(m.n).toBe(1);
  });

  it("AI credits: 12 concurrent messages, limit 3 → exactly 3 allowed", async () => {
    const out = await Promise.all(Array.from({ length: 12 }, () => consumeCredit("visitor-race", "stylist", 3)));
    expect(out.filter((x) => x.ok)).toHaveLength(3);
    const [u] = await rows<{ count: number }>(sql`select count from ai_usage where visitor_id = 'visitor-race'`);
    expect(Number(u.count)).toBe(3);
  });

  it("two concurrent refunds that together exceed the total: only one is recorded", async () => {
    const r = await placeOrder(user(users[1]), await cartFor(users[1], 1), input);
    if (!r.ok) throw new Error(r.error);
    const [p] = await rows<{ invoice_id: string }>(sql`select invoice_id from payments where order_id = ${r.orderId}`);
    mockPayInvoice(p.invoice_id);
    await markPaid(r.orderId, "callback");
    const amount = 50_000; // 2 × 50,000 > 73,000
    const out = await Promise.all(
      ["BANK-A", "BANK-B"].map((ref) => recordRefund({ orderId: r.orderId, amountMnt: amount, bankReference: ref, reason: "race", restock: [], notify: false }, ADMIN)),
    );
    expect(out.filter((x) => x.ok)).toHaveLength(1);
    const [o] = await rows<{ refunded_mnt: number }>(sql`select refunded_mnt from orders where id = ${r.orderId}`);
    expect(Number(o.refunded_mnt)).toBe(amount);
  });

  it("email outbox: three senders at once deliver each email exactly once", async () => {
    const sent: string[] = [];
    setSenderForTest(async (m) => {
      sent.push(m.idempotencyKey);
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true, id: `re_${m.idempotencyKey}` };
    });
    for (let i = 0; i < 10; i++) await db.execute(sql`insert into emails(type, dedupe_key, "to") values ('admin.payment_alert', ${`admin:race:${i}`}, 'owner@shop.mn')`);
    await Promise.all([deliverPendingEmails(), deliverPendingEmails(), deliverPendingEmails()]);
    setSenderForTest(null);
    expect(sent).toHaveLength(10);
    expect(new Set(sent).size).toBe(10);
  });
});
