import { beforeEach, describe, expect, it, vi } from "vitest";

Object.assign(process.env, {
  NEXT_PUBLIC_APP_URL: "https://shop.test",
  DATABASE_URL: "postgres://unused",
  NEON_AUTH_BASE_URL: "https://auth.test",
  NEON_AUTH_COOKIE_SECRET: "x".repeat(40),
  VERIFY_MN_MODE: "mock",
  ADMIN_ALERT_EMAIL: "admin@shop.mn",
});

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));

import { deliverPendingEmails, MAX_EMAIL_ATTEMPTS, setSenderForTest, type Sender } from "@/server/email";
import { alertAdmin, queueEmail } from "@/server/ops";
import { testDb } from "../helpers/pglite";

let t: Awaited<ReturnType<typeof testDb>>;
const q = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) => (await t.client.query<R>(text, params)).rows;

type Sent = Parameters<Sender>[0];
let sent: Sent[];
let nextResult: (m: Sent) => Awaited<ReturnType<Sender>>;

beforeEach(async () => {
  t = await testDb();
  holder.db = t.db;
  sent = [];
  nextResult = () => ({ ok: true, id: `re_${sent.length}` });
  setSenderForTest(async (m) => {
    sent.push(m);
    return nextResult(m);
  });
  await t.client.exec(`
    insert into categories(slug, name) values ('c', 'C');
    insert into products(slug, name, category_id, description, brand, status) values ('vase', 'Ваар', 1, 'd', 'Maison', 'active');
    insert into product_variants(product_id, sku, price_mnt, stock, low_stock_threshold) values (1, 'VASE', 68000, 2, 5);
    insert into orders(id, email, phone, status, subtotal_mnt, shipping_mnt, tax_mnt, total_mnt, shipping_address, carrier, tracking_number)
      overriding system value
      values (1042, 'bat@shop.mn', '99112233', 'paid', 68000, 5000, 6636, 73000,
        '{"name":"Бат","phone":"99112233","district":"Сүхбаатар","khoroo":"1","detail":"Энхтайвны өргөн чөлөө 1"}', 'Maison хүргэлт', 'TRK-77');
    insert into order_items(order_id, product_id, variant_id, product_slug, name, sku, options, unit_price_mnt, qty)
      values (1042, 1, 1, 'vase', 'Ваар', 'VASE', '{"color":"Цагаан"}', 68000, 1);
  `);
});

const rows = () => q<{ id: number; status: string; attempts: number; provider_id: string | null; error: string | null }>(`select id, status, attempts, provider_id, error from emails order by id`);
const events = () => q<{ type: string; note: string }>(`select type, note from order_events order by id`);
const due = () => q(`update emails set next_attempt_at = now() - interval '1 minute'`);

describe("email outbox", () => {
  it("renders a confirmation with items, totals and address, marks sent only after the provider returns an id", async () => {
    await queueEmail("order.confirmation", "order.confirmation:1042", "bat@shop.mn", 1042);
    expect(await events()).toEqual([]); // queued ≠ sent

    const r = await deliverPendingEmails();
    expect(r).toEqual({ configured: true, sent: 1, failed: 0, skipped: 0 });
    expect(sent).toHaveLength(1);
    const m = sent[0];
    expect(m.to).toBe("bat@shop.mn");
    expect(m.subject).toContain("ORD-1042");
    expect(m.html).toContain("Ваар");
    expect(m.html).toContain("73,000₮");
    expect(m.html).toContain("Энхтайвны өргөн чөлөө 1");
    expect(m.html).toContain("https://shop.test/account/orders/1042");
    expect(m.text).toContain("ORD-1042");
    // Never lottery / eBarimt QR data in email.
    expect(m.html.toLowerCase()).not.toMatch(/lottery|сугалаа/);
    expect(m.idempotencyKey).toMatch(/^email-\d+$/);

    expect(await rows()).toMatchObject([{ status: "sent", attempts: 1, provider_id: "re_1", error: null }]);
    expect(await events()).toEqual([{ type: "email_sent", note: "order.confirmation" }]);

    // Nothing left to send; the same dedupe key is not queued twice.
    expect(await queueEmail("order.confirmation", "order.confirmation:1042", "bat@shop.mn", 1042)).toBe(false);
    expect((await deliverPendingEmails()).sent).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("a provider failure is recorded as failed (no email_sent event), retried after backoff, then gives up", async () => {
    nextResult = () => ({ ok: false, error: "application_error 500: boom" });
    await queueEmail("order.shipped", "order.shipped:1042", "bat@shop.mn", 1042);

    expect((await deliverPendingEmails()).failed).toBe(1);
    expect(await rows()).toMatchObject([{ status: "failed", attempts: 1, provider_id: null, error: "application_error 500: boom" }]);
    expect(await events()).toEqual([]);

    // Backoff: not retried right away.
    expect((await deliverPendingEmails()).failed).toBe(0);
    for (let i = 2; i <= MAX_EMAIL_ATTEMPTS; i++) {
      await due();
      await deliverPendingEmails();
    }
    await due();
    await deliverPendingEmails(); // over the limit: not claimed again
    expect(sent).toHaveLength(MAX_EMAIL_ATTEMPTS);
    expect((await rows())[0]).toMatchObject({ status: "failed", attempts: MAX_EMAIL_ATTEMPTS });

    // Shipped email carries tracking.
    expect(sent[0].html).toContain("TRK-77");
  });

  it("permanent errors (403/422) stop retrying at once", async () => {
    nextResult = () => ({ ok: false, error: "validation_error 403: domain not verified", permanent: true });
    await queueEmail("order.delivered", "order.delivered:1042", "bat@shop.mn", 1042);
    await deliverPendingEmails();
    await due();
    await deliverPendingEmails();
    expect(sent).toHaveLength(1);
    expect((await rows())[0]).toMatchObject({ status: "failed", attempts: MAX_EMAIL_ATTEMPTS });
  });

  it("concurrent senders never send the same row twice", async () => {
    for (let i = 0; i < 6; i++) await queueEmail("order.delivered", `order.delivered:1042:${i}`, "bat@shop.mn", 1042);
    await Promise.all([deliverPendingEmails(), deliverPendingEmails(), deliverPendingEmails()]);
    expect(sent).toHaveLength(6);
    expect(new Set(sent.map((m) => m.idempotencyKey)).size).toBe(6);
  });

  it("without RESEND_API_KEY nothing is claimed: rows stay pending", async () => {
    setSenderForTest(null);
    await queueEmail("order.confirmation", "order.confirmation:1042", "bat@shop.mn", 1042);
    expect(await deliverPendingEmails()).toEqual({ configured: false, sent: 0, failed: 0, skipped: 0 });
    expect(await rows()).toMatchObject([{ status: "pending", attempts: 0 }]);
  });

  it("reserved test addresses are never queued or sent", async () => {
    for (const to of ["demo@example.com", "a@e2e.maison.test", "x@foo.invalid", "y@host.localhost"]) expect(await queueEmail("order.confirmation", `t:${to}`, to, 1042), to).toBe(false);
    // A row that slipped in (e.g. inserted by hand) is skipped, not sent.
    await q(`insert into emails(type, dedupe_key, "to", order_id) values ('order.confirmation', 'manual', 'z@shop.test', 1042)`);
    expect(await deliverPendingEmails()).toMatchObject({ sent: 0, skipped: 1 });
    expect(sent).toHaveLength(0);
  });

  it("@example.com is never queued; refund and admin low-stock emails render their details", async () => {
    expect(await queueEmail("order.confirmation", "x:1", "demo@example.com", 1042)).toBe(false);
    await q(`insert into refunds(order_id, amount_mnt, reason, bank_reference, created_by) values (1042, 20000, 'гэмтэлтэй', 'BANK-1', '00000000-0000-0000-0000-000000000000')`);
    await q(`update orders set refunded_mnt = 20000, status = 'partially_refunded' where id = 1042`);
    await queueEmail("order.refunded", "order.refunded:1042:1", "bat@shop.mn", 1042);
    await alertAdmin("low_stock", "1:2", 1042);
    await deliverPendingEmails();

    expect(sent.map((m) => m.to)).toEqual(["bat@shop.mn", "admin@shop.mn"]);
    expect(sent[0].html).toContain("20,000₮");
    expect(sent[0].html).not.toContain("BANK-1");
    expect(sent[1].subject).toContain("low_stock");
    expect(sent[1].html).toContain("VASE");
    expect(sent[1].html).toContain("https://shop.test/admin/orders/1042");
    expect(await events()).toEqual([{ type: "email_sent", note: "order.refunded" }]); // admin alerts are not order history
  });
});
