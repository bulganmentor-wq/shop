import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// ─── Environment & module mocks (before importing app code) ────────────────
Object.assign(process.env, {
  NEXT_PUBLIC_APP_URL: "https://shop.test",
  DATABASE_URL: "postgres://unused",
  NEON_AUTH_BASE_URL: "https://auth.test",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(40),
  VERIFY_MN_MODE: "mock",
  VERIFY_MN_CALLBACK_SECRET: "test-callback-secret",
  ADMIN_ALERT_EMAIL: "owner@shop.test",
});

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/cache", () => ({ revalidateTag: () => {}, updateTag: () => {}, cacheTag: () => {}, cacheLife: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
vi.mock("@/lib/auth/guards", () => ({ getSessionUser: async () => null }));

import type { SessionUser } from "@/lib/auth/guards";
import { mockPayInvoice, mockState, resetMock, VerifyError } from "@/lib/verifymn";
import { recordRefund, updateOrderStatus } from "@/server/admin-orders";
import { placeOrder, type CheckoutInput } from "@/server/checkout";
import { issueForOrder, reconcileReceipts, reissueForCustomer } from "@/server/ebarimt";
import { financeCsv, financeRows } from "@/server/finance";
import { markPaid, setRetryDelaysForTest } from "@/server/payments";
import { testDb } from "../helpers/pglite";

type T = Awaited<ReturnType<typeof testDb>>;
let t: T;

const U1 = "11111111-1111-1111-1111-111111111111";
const ADMIN = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const user = (id: string): SessionUser => ({ id, email: "buyer@shop.test", name: "Тест", image: null, isAdmin: false });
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
const stock = async (variantId: number) => Number((await q<{ stock: number }>(`select stock from product_variants where id = $1`, [variantId]))[0].stock);
const status = async (id: number) => (await q<{ status: string }>(`select status from orders where id = $1`, [id]))[0].status;
const receipts = async (orderId: number) =>
  q<{ status: string; amount_mnt: number; idempotency_key: string; ddtd: string | null }>(
    `select status, amount_mnt, idempotency_key, ddtd from ebarimt_receipts where order_id = $1 order by id`,
    [orderId],
  );

/** Places an order (2 × vase-L 90,000 + shipping 5,000 = 185,000) and pays it. */
async function paidOrder(lines: [variantId: number, qty: number][] = [[2, 2]]) {
  const [c] = await q<{ id: string }>(`insert into carts(user_id) values ($1) on conflict (user_id) do update set updated_at = now() returning id`, [U1]);
  await q(`delete from cart_items where cart_id = $1`, [c.id]);
  for (const [v, n] of lines) await q(`insert into cart_items(cart_id, variant_id, qty) values ($1, $2, $3)`, [c.id, v, n]);
  const res = await placeOrder(user(U1), c.id, input);
  if (!res.ok) throw new Error(res.error);
  const [p] = await q<{ invoice_id: string }>(`select invoice_id from payments where order_id = $1`, [res.orderId]);
  mockPayInvoice(p.invoice_id);
  expect((await markPaid(res.orderId, "poll")).state).toBe("paid");
  return res.orderId;
}

beforeAll(() => setRetryDelaysForTest([0, 0, 0]));

beforeEach(async () => {
  t = await testDb();
  holder.db = t.db;
  resetMock();
  await t.client.exec(`
    insert into neon_auth."user"(id, email, role) values ('${U1}', 'buyer@shop.test', 'user'), ('${ADMIN}', 'admin@shop.test', 'admin');
    insert into categories(slug, name) values ('c', 'C');
    insert into products(slug, name, category_id, description, brand, status) values ('vase', 'Ваар', 1, 'd', 'Maison', 'active');
    insert into product_variants(product_id, sku, price_mnt, stock) values (1, 'VASE', 68000, 1);
    insert into product_variants(product_id, sku, size, price_mnt, stock) values (1, 'VASE-L', 'L', 90000, 10);
  `);
});

describe("admin status changes (state machine)", () => {
  it("rejects every wrong transition and changes nothing", async () => {
    const id = await paidOrder();
    for (const to of ["paid", "pending", "delivered", "cancelled", "refunded", "partially_refunded"] as const) {
      const r = await updateOrderStatus(id, { to }, ADMIN);
      expect(r.ok, `paid → ${to}`).toBe(false);
    }
    expect(await status(id)).toBe("paid");
  });

  it("walks the fulfilment path; shipping requires a carrier; events are logged", async () => {
    const id = await paidOrder();
    expect((await updateOrderStatus(id, { to: "processing" }, ADMIN)).ok).toBe(true);
    expect((await updateOrderStatus(id, { to: "shipped" }, ADMIN)).ok).toBe(false);
    expect((await updateOrderStatus(id, { to: "shipped", carrier: "Өөрийн жолооч", trackingNumber: "UB-77", notify: true }, ADMIN)).ok).toBe(true);
    expect((await updateOrderStatus(id, { to: "processing" }, ADMIN)).ok).toBe(false);
    expect((await updateOrderStatus(id, { to: "delivered" }, ADMIN)).ok).toBe(true);
    const [o] = await q<{ status: string; carrier: string; tracking_number: string }>(`select status, carrier, tracking_number from orders where id = $1`, [id]);
    expect(o).toMatchObject({ status: "delivered", carrier: "Өөрийн жолооч", tracking_number: "UB-77" });
    const types = (await q<{ type: string; actor: string }>(`select type, actor from order_events where order_id = $1 and actor like 'admin:%' order by id`, [id])).map((e) => e.type);
    expect(types).toEqual(["status_changed", "status_changed", "email_queued", "status_changed"]);
    // Queued, not claimed as sent.
    expect(await q(`select type, status from emails where type = 'order.shipped'`)).toEqual([{ type: "order.shipped", status: "pending" }]);
  });

  it("admin can cancel an unpaid order and its stock comes back", async () => {
    const [c] = await q<{ id: string }>(`insert into carts(user_id) values ($1) returning id`, [U1]);
    await q(`insert into cart_items(cart_id, variant_id, qty) values ($1, 2, 3)`, [c.id]);
    const res = await placeOrder(user(U1), c.id, input);
    if (!res.ok) throw new Error(res.error);
    expect(await stock(2)).toBe(7);
    expect((await updateOrderStatus(res.orderId, { to: "cancelled", note: "утас холбогдсонгүй" }, ADMIN)).ok).toBe(true);
    expect(await status(res.orderId)).toBe("cancelled");
    expect(await stock(2)).toBe(10);
  });

  it("two admins changing the same order: only one wins", async () => {
    const id = await paidOrder();
    const [a, b] = await Promise.all([
      updateOrderStatus(id, { to: "processing" }, ADMIN),
      updateOrderStatus(id, { to: "shipped", carrier: "Жолооч" }, ADMIN),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });
});

describe("refunds", () => {
  it("never exceeds the paid amount, even concurrently", async () => {
    const id = await paidOrder(); // 185,000
    const r1 = recordRefund({ orderId: id, amountMnt: 100_000, bankReference: "TX-1", reason: "", restock: [], notify: false }, ADMIN);
    const r2 = recordRefund({ orderId: id, amountMnt: 100_000, bankReference: "TX-2", reason: "", restock: [], notify: false }, ADMIN);
    const results = await Promise.all([r1, r2]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const [o] = await q<{ refunded_mnt: number; status: string }>(`select refunded_mnt, status from orders where id = $1`, [id]);
    expect(o).toEqual({ refunded_mnt: 100_000, status: "partially_refunded" });
    const over = await recordRefund({ orderId: id, amountMnt: 85_001, bankReference: "TX-3", reason: "", restock: [], notify: false }, ADMIN);
    expect(over.ok).toBe(false);
    const rest = await recordRefund({ orderId: id, amountMnt: 85_000, bankReference: "TX-3", reason: "", restock: [], notify: false }, ADMIN);
    expect(rest.ok).toBe(true);
    expect(await status(id)).toBe("refunded");
  });

  it("bank reference cannot be reused", async () => {
    const id = await paidOrder();
    expect((await recordRefund({ orderId: id, amountMnt: 1_000, bankReference: "TX-9", reason: "", restock: [], notify: false }, ADMIN)).ok).toBe(true);
    const dup = await recordRefund({ orderId: id, amountMnt: 1_000, bankReference: "TX-9", reason: "", restock: [], notify: false }, ADMIN);
    expect(dup).toMatchObject({ ok: false });
  });

  it("restocks only selected lines, never beyond the ordered quantity", async () => {
    const id = await paidOrder(); // 2 units of variant 2 → stock 8
    const [item] = await q<{ id: number }>(`select id from order_items where order_id = $1`, [id]);
    const tooMany = await recordRefund({ orderId: id, amountMnt: 90_000, bankReference: "TX-A", reason: "", restock: [{ orderItemId: item.id, qty: 3 }], notify: false }, ADMIN);
    expect(tooMany.ok).toBe(false);
    expect(await stock(2)).toBe(8);
    expect(await q(`select count(*)::int n from refunds`)).toEqual([{ n: 0 }]);
    const ok = await recordRefund({ orderId: id, amountMnt: 90_000, bankReference: "TX-A", reason: "гэмтэлтэй", restock: [{ orderItemId: item.id, qty: 1 }], notify: true }, ADMIN);
    expect(ok.ok).toBe(true);
    expect(await stock(2)).toBe(9);
  });

  it("cannot refund an unpaid order", async () => {
    const [c] = await q<{ id: string }>(`insert into carts(user_id) values ($1) returning id`, [U1]);
    await q(`insert into cart_items(cart_id, variant_id, qty) values ($1, 2, 1)`, [c.id]);
    const res = await placeOrder(user(U1), c.id, input);
    if (!res.ok) throw new Error(res.error);
    const r = await recordRefund({ orderId: res.orderId, amountMnt: 1_000, bankReference: "TX-P", reason: "", restock: [], notify: false }, ADMIN);
    expect(r.ok).toBe(false);
  });
});

describe("eBarimt", () => {
  it("issues once with items matching the total; lottery returned, never stored", async () => {
    const id = await paidOrder();
    const r = await issueForOrder(id, true);
    expect(r.state).toBe("issued");
    if (r.state !== "issued") return;
    expect(r.receipt.amountMnt).toBe(185_000);
    expect(r.receipt.lottery).toBeTruthy();
    const cols = (await q<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'ebarimt_receipts'`)).map((c) => c.column_name);
    expect(cols).not.toContain("lottery");
    expect(cols).not.toContain("qr_data");
    expect(await issueForOrder(id, true)).toMatchObject({ state: "already" });
    expect(mockState().receiptCalls).toBe(1);
  });

  it("RESULT_UNKNOWN is retried with the SAME key (no duplicate receipt)", async () => {
    const id = await paidOrder();
    mockState().issueButLoseNext = 1;
    expect(await issueForOrder(id, true)).toEqual({ state: "pending" });
    expect((await receipts(id))[0]).toMatchObject({ status: "unknown", idempotency_key: `order-${id}-ebarimt-1` });
    await q(`update ebarimt_receipts set created_at = now() - interval '5 minutes'`);
    await reconcileReceipts();
    const rs = await receipts(id);
    expect(rs).toHaveLength(1);
    expect(rs[0]).toMatchObject({ status: "issued", idempotency_key: `order-${id}-ebarimt-1` });
    expect(mockState().receipts.size).toBe(1);
  });

  it("424 THIRD_PARTY also retries the same key", async () => {
    const id = await paidOrder();
    mockState().failNextReceipts = [new VerifyError(424, "THIRD_PARTY", "down")];
    expect(await issueForOrder(id, true)).toEqual({ state: "pending" });
    const again = await issueForOrder(id, true);
    expect(again.state).toBe("issued");
    expect((await receipts(id)).map((r) => r.idempotency_key)).toEqual([`order-${id}-ebarimt-1`]);
  });

  it("settings error: failed + admin alert, a later attempt uses a new key", async () => {
    const id = await paidOrder();
    mockState().failNextReceipts = [new VerifyError(409, "SETTINGS_INCOMPLETE", "seller")];
    expect((await issueForOrder(id, true)).state).toBe("error");
    expect(await q(`select type from emails where type = 'admin.payment_alert'`)).toHaveLength(1);
    expect((await issueForOrder(id, true)).state).toBe("issued");
    expect((await receipts(id)).map((r) => r.status)).toEqual(["failed", "issued"]);
  });

  it("customer re-view returns the old receipt and issues a new one", async () => {
    const id = await paidOrder();
    await issueForOrder(id, true);
    const r = await reissueForCustomer(id);
    expect(r.state).toBe("issued");
    expect((await receipts(id)).map((x) => x.status)).toEqual(["returned", "issued"]);
  });

  it("partial refund: receipt returned and reissued for the remainder; full refund: returned", async () => {
    const id = await paidOrder();
    await issueForOrder(id, true);
    await recordRefund({ orderId: id, amountMnt: 85_000, bankReference: "TX-R1", reason: "", restock: [], notify: false }, ADMIN);
    let rs = await receipts(id);
    expect(rs.map((x) => [x.status, x.amount_mnt])).toEqual([
      ["returned", 185_000],
      ["issued", 100_000],
    ]);
    await recordRefund({ orderId: id, amountMnt: 100_000, bankReference: "TX-R2", reason: "", restock: [], notify: false }, ADMIN);
    rs = await receipts(id);
    expect(rs.map((x) => x.status)).toEqual(["returned", "returned"]);
  });

  it("cron issues receipts for orders paid over 24 h ago that nobody viewed", async () => {
    const id = await paidOrder();
    expect((await reconcileReceipts()).issued).toBe(0);
    await q(`update orders set paid_at = now() - interval '25 hours' where id = $1`, [id]);
    expect((await reconcileReceipts()).issued).toBe(1);
    expect((await receipts(id))[0].status).toBe("issued");
  });

  it("seed orders never get receipts", async () => {
    const id = await paidOrder();
    await q(`update orders set is_seed = true where id = $1`, [id]);
    expect(await issueForOrder(id, true)).toEqual({ state: "not_eligible" });
  });
});

describe("finance CSV", () => {
  it("lists paid orders with fee, refund and ДДТД; neutralises formula cells", async () => {
    const id = await paidOrder();
    await issueForOrder(id, true);
    await q(`update orders set email = '=HYPERLINK("x")' where id = $1`, [id]);
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    const rows = await financeRows(today, today);
    expect(rows).toHaveLength(1);
    const csv = financeCsv(rows);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const line = csv.split("\r\n")[1];
    expect(line).toContain(`ORD-${id}`);
    expect(line).toContain(",185000,3700,181300,");
    expect(line).toContain(`"'=HYPERLINK(""x"")"`);
    expect(line).toMatch(/0{20,}\d+$/); // ДДТД
  });
});
