import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// ─── Environment & module mocks (before importing app code) ────────────────
const SECRET = "test-callback-secret";
Object.assign(process.env, {
  NEXT_PUBLIC_APP_URL: "https://shop.test",
  DATABASE_URL: "postgres://unused",
  NEON_AUTH_BASE_URL: "https://auth.test",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(40),
  VERIFY_MN_MODE: "mock",
  VERIFY_MN_CALLBACK_SECRET: SECRET,
  CRON_SECRET: "cron-secret-for-tests-1234",
  ADMIN_ALERT_EMAIL: "admin@shop.test",
});

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
vi.mock("@/lib/auth/guards", () => ({ getSessionUser: async () => null }));
// Route handlers call connection() to opt out of prerendering; there is no request scope in tests.
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

import { sql } from "drizzle-orm";
import { GET as callbackGET } from "@/app/api/verify/qpay/callback/route";
import { mockPayInvoice, mockState, signForTest, VerifyError } from "@/lib/verifymn";
import type { SessionUser } from "@/lib/auth/guards";
import { placeOrder, type CheckoutInput } from "@/server/checkout";
import { cancelPendingOrder, markPaid, pollPayment, reconcile, setRetryDelaysForTest } from "@/server/payments";
import { testDb } from "../helpers/pglite";

type T = Awaited<ReturnType<typeof testDb>>;
let t: T;

const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const user = (id: string): SessionUser => ({ id, email: `${id.slice(0, 4)}@shop.test`, name: "Тест", image: null, isAdmin: false });
const input: CheckoutInput = {
  name: "Бат Болд",
  phone: "99112233",
  district: "Сүхбаатар",
  khoroo: "1-р хороо",
  detail: "10-р байр, 2-р орц, 15 тоот",
  deliveryMethod: "standard",
  ebarimtType: "citizen",
};

const q = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) => (await t.client.query<R>(text, params)).rows;
const stock = async (variantId = 1) => Number((await q<{ stock: number }>(`select stock from product_variants where id = $1`, [variantId]))[0].stock);
const order = async (id: number) => (await q<{ status: string }>(`select status from orders where id = $1`, [id]))[0];
const payment = async (orderId: number) =>
  (await q<{ status: string; invoice_id: string; amount_mnt: number }>(`select status, invoice_id, amount_mnt from payments where order_id = $1 order by id desc limit 1`, [orderId]))[0];

async function cartFor(userId: string, lines: [variantId: number, qty: number][]) {
  const [c] = await q<{ id: string }>(`insert into carts(user_id) values ($1) returning id`, [userId]);
  for (const [v, n] of lines) await q(`insert into cart_items(cart_id, variant_id, qty) values ($1, $2, $3)`, [c.id, v, n]);
  return c.id;
}

async function placed(userId = U1, lines: [number, number][] = [[1, 1]]) {
  const res = await placeOrder(user(userId), await cartFor(userId, lines), input);
  if (!res.ok) throw new Error(res.error);
  return res.orderId;
}

beforeAll(() => setRetryDelaysForTest([0, 0, 0]));

beforeEach(async () => {
  t = await testDb();
  holder.db = t.db;
  const s = mockState();
  s.invoices.clear();
  s.byKey.clear();
  s.failNextCreates = [];
  s.createCalls = 0;
  await t.client.exec(`
    insert into neon_auth."user"(id, email) values ('${U1}', 'a@shop.test'), ('${U2}', 'b@shop.test');
    insert into categories(slug, name) values ('c', 'C');
    insert into products(slug, name, category_id, description, brand, status) values ('vase', 'Ваар', 1, 'd', 'Maison', 'active');
    insert into product_variants(product_id, sku, price_mnt, stock) values (1, 'VASE', 68000, 1);
    insert into product_variants(product_id, sku, size, price_mnt, stock) values (1, 'VASE-L', 'L', 90000, 10);
  `);
});

describe("checkout & stock", () => {
  it("last unit bought concurrently: exactly one order succeeds", async () => {
    const [c1, c2] = [await cartFor(U1, [[1, 1]]), await cartFor(U2, [[1, 1]])];
    const results = await Promise.all([placeOrder(user(U1), c1, input), placeOrder(user(U2), c2, input)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false });
    expect(await stock(1)).toBe(0);
    expect(Number((await q<{ n: number }>(`select count(*)::int n from orders`))[0].n)).toBe(1);
  });

  it("order total = subtotal + shipping; invoice opened for exactly that amount", async () => {
    const id = await placed();
    const [o] = await q<{ subtotal_mnt: number; shipping_mnt: number; total_mnt: number; tax_mnt: number }>(`select * from orders where id = $1`, [id]);
    expect([o.subtotal_mnt, o.shipping_mnt, o.total_mnt]).toEqual([68000, 5000, 73000]);
    expect(o.tax_mnt).toBe(Math.round((73000 * 10) / 110));
    expect(await payment(id)).toMatchObject({ status: "open", amount_mnt: 73000 });
  });

  it("same cart submitted twice reuses the pending order; a changed cart cancels it", async () => {
    const cart = await cartFor(U1, [[2, 1]]);
    const a = await placeOrder(user(U1), cart, input);
    const b = await placeOrder(user(U1), cart, input);
    expect(a).toEqual(b);
    expect(mockState().invoices.size).toBe(1);
    await q(`update cart_items set qty = 2 where cart_id = $1`, [cart]);
    const c = await placeOrder(user(U1), cart, input);
    expect(c.ok && a.ok && c.orderId !== a.orderId).toBe(true);
    expect((await order((a as { orderId: number }).orderId)).status).toBe("cancelled");
    expect(await stock(2)).toBe(8);
  });

  it("invoice timeout is retried with the same key: no duplicate invoice", async () => {
    mockState().failNextCreates = [new VerifyError(0, "TIMEOUT", "timeout")];
    const id = await placed();
    expect(mockState().createCalls).toBe(2);
    expect(mockState().invoices.size).toBe(1);
    expect(await payment(id)).toMatchObject({ status: "open" });
  });

  it("Verify.MN down: create_failed, order cancelled, stock restored", async () => {
    mockState().failNextCreates = [1, 2, 3].map(() => new VerifyError(503, "UNAVAILABLE", "down"));
    const res = await placeOrder(user(U1), await cartFor(U1, [[1, 1]]), input);
    expect(res.ok).toBe(false);
    const [o] = await q<{ id: number; status: string }>(`select id, status from orders`);
    expect(o.status).toBe("cancelled");
    expect(await payment(o.id)).toMatchObject({ status: "create_failed" });
    expect(await stock(1)).toBe(1);
  });

  it("402 insufficient balance alerts the admin (no retry)", async () => {
    process.env.ADMIN_ALERT_EMAIL = "owner@shop.test";
    mockState().failNextCreates = [new VerifyError(402, "INSUFFICIENT_BALANCE", "balance")];
    const res = await placeOrder(user(U1), await cartFor(U1, [[1, 1]]), input);
    expect(res.ok).toBe(false);
    expect(mockState().createCalls).toBe(1);
  });
});

describe("payment confirmation", () => {
  it("two callbacks at once are processed exactly once", async () => {
    const id = await placed();
    mockPayInvoice((await payment(id)).invoice_id);
    const r = await Promise.all([markPaid(id, "callback"), markPaid(id, "callback")]);
    expect(r.map((x) => x.state).sort()).toEqual(["already", "paid"]);
    expect((await order(id)).status).toBe("paid");
    expect(Number((await q<{ n: number }>(`select count(*)::int n from order_events where order_id = $1 and type = 'paid'`, [id]))[0].n)).toBe(1);
  });

  it("low-stock alert only for a paid order, once per variant and stock level; an abandoned checkout alerts nothing", async () => {
    const lowAlerts = async () => (await q<{ dedupe_key: string }>(`select dedupe_key from emails where dedupe_key like 'admin:low_stock:%'`)).map((r) => r.dedupe_key);
    // Abandoned: reserved stock drops to 0, hold expires, cron cancels.
    const abandoned = await placed();
    await q(`update orders set hold_expires_at = now() - interval '1 minute' where id = $1`, [abandoned]);
    await reconcile();
    expect(await lowAlerts()).toEqual([]);

    const id = await placed(U2);
    mockPayInvoice((await payment(id)).invoice_id);
    await markPaid(id, "callback");
    expect(await lowAlerts()).toEqual(["admin:low_stock:1:0"]);
    expect(Number((await q<{ n: number }>(`select count(*)::int n from emails where type = 'order.confirmation'`))[0].n)).toBe(1);
  });

  it("callback + poll at once are processed exactly once", async () => {
    const id = await placed();
    mockPayInvoice((await payment(id)).invoice_id);
    await Promise.all([markPaid(id, "callback"), pollPayment(id, U1)]);
    expect((await order(id)).status).toBe("paid");
    expect(Number((await q<{ n: number }>(`select count(*)::int n from order_events where order_id = $1 and type = 'paid'`, [id]))[0].n)).toBe(1);
  });

  it("amount mismatch never marks the order paid", async () => {
    const id = await placed();
    mockPayInvoice((await payment(id)).invoice_id, 100);
    expect((await markPaid(id, "callback")).state).toBe("amount_mismatch");
    expect((await order(id)).status).toBe("pending");
    expect(await payment(id)).toMatchObject({ status: "amount_mismatch" });
  });

  it("unpaid invoice stays pending", async () => {
    const id = await placed();
    expect((await markPaid(id, "poll")).state).toBe("not_paid");
    expect((await order(id)).status).toBe("pending");
  });

  it("no callback: cron confirms the payment", async () => {
    const id = await placed();
    mockPayInvoice((await payment(id)).invoice_id);
    const report = await reconcile();
    expect(report.paid).toBe(1);
    expect((await order(id)).status).toBe("paid");
  });

  it("polling only checks Verify.MN once per 3 s and only for the owner", async () => {
    const id = await placed();
    expect(await pollPayment(id, U2)).toBeNull();
    await pollPayment(id, U1);
    const first = (await q<{ last_checked_at: string }>(`select last_checked_at from payments where order_id = $1`, [id]))[0].last_checked_at;
    mockPayInvoice((await payment(id)).invoice_id);
    const v = await pollPayment(id, U1); // within 3 s: answered from DB
    expect(v?.orderStatus).toBe("pending");
    expect((await q<{ last_checked_at: string }>(`select last_checked_at from payments where order_id = $1`, [id]))[0].last_checked_at).toEqual(first);
  });
});

describe("callback route signature", () => {
  const call = async (id: number, header: (path: string) => string | null) => {
    const p = await payment(id);
    const path = `/api/verify/qpay/callback?order=${id}&invoiceId=${p.invoice_id}&status=PAID&amount=${p.amount_mnt}&paidAt=2026-12-18T06:31:02.000Z`;
    const h = header(path);
    return callbackGET(new Request(`https://shop.test${path}`, { headers: h ? { "x-verify-signature": h } : {} }));
  };

  it("missing, wrong or stale signature → 401 and nothing changes", async () => {
    const id = await placed();
    mockPayInvoice((await payment(id)).invoice_id);
    expect((await call(id, () => null)).status).toBe(401);
    expect((await call(id, (p) => signForTest(p, "wrong-secret"))).status).toBe(401);
    expect((await call(id, (p) => signForTest(p, SECRET, Math.floor(Date.now() / 1000) - 301))).status).toBe(401);
    expect((await order(id)).status).toBe("pending");
  });

  it("valid signature → 200, verified via GET, order paid", async () => {
    const id = await placed();
    mockPayInvoice((await payment(id)).invoice_id);
    const res = await call(id, (p) => signForTest(p, SECRET));
    expect(res.status).toBe(200);
    expect((await order(id)).status).toBe("paid");
  });

  it("a signed callback for an unpaid invoice does not mark it paid", async () => {
    const id = await placed();
    expect((await call(id, (p) => signForTest(p, SECRET))).status).toBe(200);
    expect((await order(id)).status).toBe("pending");
  });
});

describe("hold expiry, cancel and late payment", () => {
  it("customer cancel restores stock", async () => {
    const id = await placed();
    expect(await stock(1)).toBe(0);
    expect(await cancelPendingOrder(id, "customer", "test")).toBe(true);
    expect(await stock(1)).toBe(1);
    expect(await cancelPendingOrder(id, "customer", "again")).toBe(false);
    expect(await stock(1)).toBe(1);
  });

  it("cron cancels orders past their hold and restores stock", async () => {
    const id = await placed();
    await q(`update orders set hold_expires_at = now() - interval '1 minute' where id = $1`, [id]);
    const report = await reconcile();
    expect(report.cancelled).toBe(1);
    expect((await order(id)).status).toBe("cancelled");
    expect(await stock(1)).toBe(1);
  });

  it("late payment with stock available: re-reserved and paid", async () => {
    const id = await placed();
    await cancelPendingOrder(id, "system", "hold_expired");
    mockPayInvoice((await payment(id)).invoice_id);
    expect((await markPaid(id, "cron")).state).toBe("paid");
    expect((await order(id)).status).toBe("paid");
    expect(await stock(1)).toBe(0);
  });

  it("late payment without stock: paid_needs_refund, order stays cancelled", async () => {
    const id = await placed();
    await cancelPendingOrder(id, "system", "hold_expired");
    await q(`update product_variants set stock = 0 where id = 1`); // sold to someone else meanwhile
    mockPayInvoice((await payment(id)).invoice_id);
    expect((await markPaid(id, "callback")).state).toBe("needs_refund");
    expect((await order(id)).status).toBe("cancelled");
    expect(await payment(id)).toMatchObject({ status: "paid_needs_refund" });
    expect(await stock(1)).toBe(0);
  });

  it("expired invoice is marked expired by cron", async () => {
    const id = await placed();
    const inv = mockState().invoices.get((await payment(id)).invoice_id)!;
    inv.expiresAt = new Date(Date.now() - 1000).toISOString();
    const report = await reconcile();
    expect(report.expired).toBe(1);
    expect(await payment(id)).toMatchObject({ status: "expired" });
  });

  it("stuck 'creating' payment is retried by cron with the same key", async () => {
    mockState().failNextCreates = [1, 2, 3].map(() => new VerifyError(503, "UNAVAILABLE", "down"));
    // Simulate a crash after the transaction: put the order back to pending/creating.
    await placeOrder(user(U1), await cartFor(U1, [[2, 1]]), input);
    const [o] = await q<{ id: number }>(`select id from orders`);
    await t.db.execute(sql`update orders set status = 'pending', hold_expires_at = now() + interval '20 minutes', cancelled_at = null where id = ${o.id}`);
    await t.db.execute(sql`update payments set status = 'creating', created_at = now() - interval '5 minutes' where order_id = ${o.id}`);
    const report = await reconcile();
    expect(report.retried).toBe(1);
    expect(await payment(o.id)).toMatchObject({ status: "open" });
  });
});
