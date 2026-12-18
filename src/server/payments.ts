import "server-only";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { cartItems, carts, orderEvents, orderItems, orders, paymentEvents, payments } from "@/db/schema";
import type { PaymentStatus } from "@/db/schema";
import { STORE_NAME, orderNumber } from "@/lib/constants";
import { env } from "@/lib/env";
import { verify, VerifyError, type Invoice } from "@/lib/verifymn";
import { alertAdmin, queueEmail } from "./ops";
import { stockChanged } from "./stock-cache";

type Source = "checkout" | "callback" | "poll" | "cron" | "admin";

// ─── Events ─────────────────────────────────────────────────────────────────
async function paymentEvent(
  e: { paymentId?: number; orderId: number; invoiceId?: string | null; source: Source; type: string; error?: string },
  q: Tx | typeof db = db,
) {
  await q.insert(paymentEvents).values({
    paymentId: e.paymentId,
    orderId: e.orderId,
    invoiceId: e.invoiceId ?? null,
    source: e.source,
    type: e.type,
    error: e.error?.slice(0, 300),
  });
}

async function orderEvent(tx: Tx, orderId: number, type: string, status: (typeof orders.$inferSelect)["status"] | null, actor = "system", note?: string) {
  await tx.insert(orderEvents).values({ orderId, type, status, actor, note });
}

const errText = (e: unknown) => (e instanceof VerifyError ? `${e.status} ${e.code}` : e instanceof Error ? e.message : String(e));

// ─── Stock ──────────────────────────────────────────────────────────────────
/** Returns every not-yet-restocked unit of an order to stock (idempotent per item). */
export async function restockOrderTx(tx: Tx, orderId: number) {
  await tx.execute(sql`
    WITH s AS (
      SELECT id, variant_id, qty - restocked_qty AS add FROM order_items
      WHERE order_id = ${orderId} AND restocked_qty < qty AND variant_id IS NOT NULL
    ), marked AS (
      UPDATE order_items oi SET restocked_qty = oi.qty FROM s WHERE oi.id = s.id RETURNING s.variant_id, s.add
    )
    UPDATE product_variants v SET stock = v.stock + x.add
    FROM (SELECT variant_id, sum(add)::int AS add FROM marked GROUP BY variant_id) x
    WHERE v.id = x.variant_id`);
}

class OutOfStock extends Error {}

/** Takes the order's units out of stock again (late payment). Throws OutOfStock if any line can't be covered. */
async function rereserveOrderTx(tx: Tx, orderId: number) {
  const items = await tx
    .select({ id: orderItems.id, variantId: orderItems.variantId, qty: orderItems.qty })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  for (const it of items) {
    if (!it.variantId) throw new OutOfStock();
    const r = await tx.execute(sql`UPDATE product_variants SET stock = stock - ${it.qty} WHERE id = ${it.variantId} AND stock >= ${it.qty} RETURNING id`);
    if (rows(r).length === 0) throw new OutOfStock();
  }
  await tx.update(orderItems).set({ restockedQty: 0 }).where(eq(orderItems.orderId, orderId));
}

const rows = (r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as Record<string, unknown>[];

// ─── Cancel ─────────────────────────────────────────────────────────────────
/**
 * pending → cancelled, stock restored, in one transaction. The QPay invoice stays
 * valid up to 24 h, so its payment row stays `open` and is still watched: a late
 * payment is handled by markPaid. No low-stock alerts are raised here.
 */
export async function cancelPendingOrder(orderId: number, actor: string, reason: string): Promise<boolean> {
  const done = await db.transaction(async (tx) => {
    const [o] = await tx
      .update(orders)
      .set({ status: "cancelled", cancelledAt: sql`now()`, holdExpiresAt: null, updatedAt: sql`now()` })
      .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
      .returning({ id: orders.id });
    if (!o) return false;
    await restockOrderTx(tx, orderId);
    await orderEvent(tx, orderId, "cancelled", "cancelled", actor, reason);
    return true;
  });
  if (done) stockChanged();
  return done;
}

// ─── Invoice creation ───────────────────────────────────────────────────────
let RETRY_DELAYS_MS = [0, 700, 2_000];
/** Tests only. */
export function setRetryDelaysForTest(d: number[]) {
  RETRY_DELAYS_MS = d;
}
const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

export function callbackUrlFor(orderId: number): string | undefined {
  const base = env().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  // Verify.MN requires https; on localhost we rely on polling + cron.
  return base.startsWith("https://") ? `${base}/api/verify/qpay/callback?order=${orderId}` : undefined;
}

/**
 * Creates the QPay invoice for a `creating` payment, outside any DB transaction.
 * Retries timeouts/5xx/424/429/IN_PROGRESS with the same key and identical body,
 * so a lost response never produces a second invoice.
 */
export async function createInvoiceForPayment(paymentId: number, source: Source = "checkout"): Promise<{ ok: true } | { ok: false; error: VerifyError | Error }> {
  const [p] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!p) return { ok: false, error: new Error("payment not found") };
  if (p.status === "open") return { ok: true };
  if (p.status !== "creating") return { ok: false, error: new Error(`payment is ${p.status}`) };

  const body = { amount: p.amountMnt, description: `${STORE_NAME} ${orderNumber(p.orderId)}`, callbackUrl: callbackUrlFor(p.orderId) };
  let last: VerifyError | Error = new Error("not attempted");
  for (const delay of RETRY_DELAYS_MS) {
    await sleep(delay);
    try {
      const inv = await verify().createInvoice(body, p.idempotencyKey);
      if (inv.amount !== p.amountMnt) throw new VerifyError(0, "AMOUNT_MISMATCH", "invoice amount differs");
      await db
        .update(payments)
        .set({
          status: "open",
          invoiceId: inv.invoiceId,
          qrText: inv.qrText ?? null,
          qrImage: inv.qrImage ?? null,
          urls: inv.urls ?? [],
          expiresAt: new Date(inv.expiresAt),
          error: null,
          updatedAt: sql`now()`,
        })
        .where(and(eq(payments.id, p.id), eq(payments.status, "creating")));
      await paymentEvent({ paymentId: p.id, orderId: p.orderId, invoiceId: inv.invoiceId, source, type: "invoice_created" });
      return { ok: true };
    } catch (e) {
      last = e instanceof Error ? e : new Error(String(e));
      await paymentEvent({ paymentId: p.id, orderId: p.orderId, source, type: "invoice_create_error", error: errText(e) });
      if (e instanceof VerifyError && e.code === "IDEMPOTENCY_CONFLICT") {
        console.error("[payments] idempotency conflict", { orderId: p.orderId });
        break;
      }
      if (!(e instanceof VerifyError) || !e.retryable) break;
    }
  }
  return { ok: false, error: last };
}

/** Invoice could not be created: payment create_failed, order cancelled, stock restored. */
export async function failCheckout(paymentId: number, error: VerifyError | Error) {
  const [p] = await db
    .update(payments)
    .set({ status: "create_failed", error: errText(error).slice(0, 200), updatedAt: sql`now()` })
    .where(and(eq(payments.id, paymentId), eq(payments.status, "creating")))
    .returning({ orderId: payments.orderId });
  if (!p) return;
  await cancelPendingOrder(p.orderId, "system", "invoice_create_failed");
  if (error instanceof VerifyError && error.needsOwner) await alertAdmin(`verify_${error.code}`, String(p.orderId), p.orderId);
}

// ─── Confirmation: the ONE path for callback, poll and cron ────────────────
export type MarkPaidResult =
  | { state: "paid" }
  | { state: "already" }
  | { state: "not_paid"; invoiceStatus: Invoice["status"] }
  | { state: "amount_mismatch" }
  | { state: "needs_refund" }
  | { state: "no_invoice" };

const WATCHED: PaymentStatus[] = ["open", "expired"];

/**
 * Re-checks the invoice with Verify.MN (never trusts the caller), requires
 * status PAID and amount === the stored payment amount, then records the payment
 * exactly once via a conditional UPDATE. A cancelled order is revived only if its
 * stock can be re-reserved atomically; otherwise the payment becomes
 * `paid_needs_refund` and the admin is alerted.
 */
export async function markPaid(orderId: number, source: Source): Promise<MarkPaidResult> {
  const [p] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, orderId), isNotNull(payments.invoiceId)))
    .orderBy(desc(payments.id))
    .limit(1);
  if (!p?.invoiceId) return { state: "no_invoice" };
  if (!WATCHED.includes(p.status)) return { state: "already" };

  const inv = await verify().getInvoice(p.invoiceId);
  await db.update(payments).set({ lastCheckedAt: sql`now()` }).where(eq(payments.id, p.id));
  if (inv.status !== "PAID") {
    if (inv.status === "EXPIRED" && p.status === "open") {
      await db.update(payments).set({ status: "expired", updatedAt: sql`now()` }).where(and(eq(payments.id, p.id), eq(payments.status, "open")));
      await paymentEvent({ paymentId: p.id, orderId, invoiceId: p.invoiceId, source, type: "invoice_expired" });
    }
    return { state: "not_paid", invoiceStatus: inv.status };
  }
  if (inv.invoiceId !== p.invoiceId || inv.amount !== p.amountMnt) {
    const [m] = await db
      .update(payments)
      .set({ status: "amount_mismatch", error: `paid ${inv.amount} != ${p.amountMnt}`, updatedAt: sql`now()` })
      .where(and(eq(payments.id, p.id), inArray(payments.status, WATCHED)))
      .returning({ id: payments.id });
    if (m) {
      await paymentEvent({ paymentId: p.id, orderId, invoiceId: p.invoiceId, source, type: "amount_mismatch" });
      await alertAdmin("amount_mismatch", String(orderId), orderId);
    }
    return { state: "amount_mismatch" };
  }

  const outcome = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(payments)
      .set({ status: "paid", paidAt: inv.paidAt ? new Date(inv.paidAt) : sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(payments.id, p.id), inArray(payments.status, WATCHED)))
      .returning({ id: payments.id });
    if (!claimed) return "already" as const;

    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    const markOrderPaid = async (type: string) => {
      await tx
        .update(orders)
        .set({ status: "paid", paidAt: sql`now()`, cancelledAt: null, holdExpiresAt: null, updatedAt: sql`now()` })
        .where(eq(orders.id, orderId));
      await orderEvent(tx, orderId, type, "paid", "verify", `QPay ${source}`);
    };

    if (o.status === "pending") {
      await markOrderPaid("paid");
      return "paid" as const;
    }
    if (o.status === "cancelled") {
      try {
        await tx.transaction(async (sp) => rereserveOrderTx(sp, orderId));
        await markOrderPaid("late_payment_accepted");
        return "late_paid" as const;
      } catch (e) {
        if (!(e instanceof OutOfStock)) throw e;
      }
    }
    // Cancelled without stock, or the order is already settled by another payment.
    await tx.update(payments).set({ status: "paid_needs_refund", updatedAt: sql`now()` }).where(eq(payments.id, p.id));
    await orderEvent(tx, orderId, "late_payment_needs_refund", null, "verify", `QPay ${source}`);
    return "needs_refund" as const;
  });

  await paymentEvent({ paymentId: p.id, orderId, invoiceId: p.invoiceId, source, type: outcome === "already" ? "duplicate_ignored" : outcome });
  if (outcome === "already") return { state: "already" };

  const [o] = await db.select({ userId: orders.userId, email: orders.email }).from(orders).where(eq(orders.id, orderId));
  if (outcome === "needs_refund") {
    await alertAdmin("late_payment_needs_refund", String(orderId), orderId);
    await queueEmail("order.late_payment_refund", `order.late_payment_refund:${orderId}`, o?.email, orderId);
    return { state: "needs_refund" };
  }
  if (outcome === "late_paid") stockChanged();
  if (o?.userId) await clearOrderedFromCart(o.userId, orderId);
  await queueEmail("order.confirmation", `order.confirmation:${orderId}`, o?.email, orderId);
  await alertLowStock(orderId);
  return { state: "paid" };
}

/**
 * Low-stock alert, only once an order is PAID (an abandoned checkout's hold is
 * never a sale). One email per variant per stock level, via the dedupe key.
 */
async function alertLowStock(orderId: number) {
  try {
    const res = await db.execute(sql`
      SELECT v.id, v.stock FROM order_items oi
      JOIN product_variants v ON v.id = oi.variant_id
      WHERE oi.order_id = ${orderId} AND v.stock <= v.low_stock_threshold`);
    const rows = (Array.isArray(res) ? res : (res as unknown as { rows: unknown[] }).rows) as { id: number; stock: number }[];
    for (const v of rows) await alertAdmin("low_stock", `${v.id}:${v.stock}`, orderId);
  } catch (e) {
    console.error("[low-stock] check failed", e instanceof Error ? e.message : e);
  }
}

/** Removes the ordered variants from the buyer's cart once the order is paid. */
async function clearOrderedFromCart(userId: string, orderId: number) {
  await db.execute(sql`
    DELETE FROM ${cartItems} WHERE cart_id = (SELECT id FROM ${carts} WHERE user_id = ${userId})
      AND variant_id IN (SELECT variant_id FROM ${orderItems} WHERE order_id = ${orderId} AND variant_id IS NOT NULL)`);
}

// ─── Polling (pay page) ─────────────────────────────────────────────────────
export type PaymentView = {
  orderStatus: (typeof orders.$inferSelect)["status"];
  paymentStatus: PaymentStatus | null;
  holdExpiresAt: string | null;
};

/**
 * Status for the order owner. Calls Verify.MN at most once per invoice per 3 s
 * (atomic lastCheckedAt claim), otherwise answers from the database.
 */
export async function pollPayment(orderId: number, userId: string): Promise<PaymentView | null> {
  const [o] = await db
    .select({ status: orders.status, holdExpiresAt: orders.holdExpiresAt })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);
  if (!o) return null;

  if (o.status === "pending" || o.status === "cancelled") {
    const claimed = rows(
      await db.execute(sql`
        UPDATE payments SET last_checked_at = now()
        WHERE id = (SELECT id FROM payments WHERE order_id = ${orderId} AND invoice_id IS NOT NULL ORDER BY id DESC LIMIT 1)
          AND status IN ('open', 'expired')
          AND (last_checked_at IS NULL OR last_checked_at < now() - interval '3 seconds')
        RETURNING id`),
    );
    if (claimed.length > 0) {
      try {
        await markPaid(orderId, "poll");
      } catch (e) {
        console.error("[payments] poll check failed", { orderId, error: errText(e) });
      }
    }
  }
  return paymentView(orderId);
}

export async function paymentView(orderId: number): Promise<PaymentView | null> {
  const [o] = await db.select({ status: orders.status, holdExpiresAt: orders.holdExpiresAt }).from(orders).where(eq(orders.id, orderId));
  if (!o) return null;
  const [p] = await db.select({ status: payments.status }).from(payments).where(eq(payments.orderId, orderId)).orderBy(desc(payments.id)).limit(1);
  return { orderStatus: o.status, paymentStatus: p?.status ?? null, holdExpiresAt: o.holdExpiresAt?.toISOString() ?? null };
}

// ─── Reconcile (cron) ───────────────────────────────────────────────────────
export type ReconcileReport = { checked: number; paid: number; expired: number; cancelled: number; retried: number; failed: number };

/**
 * Safety net when callbacks never arrive:
 * 1. open invoices (incl. those of cancelled orders, up to their 24 h expiry) → markPaid
 * 2. pending orders past their hold → cancelled, stock restored
 * 3. payments stuck in `creating` (crash before the invoice call) → retry same key, else fail
 */
export async function reconcile(limit = 50): Promise<ReconcileReport> {
  const report: ReconcileReport = { checked: 0, paid: 0, expired: 0, cancelled: 0, retried: 0, failed: 0 };

  const open = await db
    .select({ orderId: payments.orderId })
    .from(payments)
    .where(and(eq(payments.status, "open"), sql`(${payments.lastCheckedAt} IS NULL OR ${payments.lastCheckedAt} < now() - interval '1 minute')`))
    .orderBy(payments.lastCheckedAt)
    .limit(limit);
  for (const { orderId } of open) {
    report.checked++;
    try {
      const r = await markPaid(orderId, "cron");
      if (r.state === "paid") report.paid++;
      if (r.state === "not_paid" && r.invoiceStatus === "EXPIRED") report.expired++;
    } catch (e) {
      report.failed++;
      console.error("[reconcile] check failed", { orderId, error: errText(e) });
    }
  }

  const overdue = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "pending"), sql`${orders.holdExpiresAt} < now()`))
    .limit(limit);
  for (const { id } of overdue) {
    if (await cancelPendingOrder(id, "system", "hold_expired")) report.cancelled++;
  }

  const stuck = await db
    .select({ id: payments.id, orderId: payments.orderId })
    .from(payments)
    .where(and(eq(payments.status, "creating"), sql`${payments.createdAt} < now() - interval '2 minutes'`))
    .limit(limit);
  for (const s of stuck) {
    const [o] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, s.orderId));
    const res = o?.status === "pending" ? await createInvoiceForPayment(s.id, "cron") : { ok: false as const, error: new Error("order not pending") };
    if (res.ok) report.retried++;
    else {
      await failCheckout(s.id, res.error);
      report.failed++;
    }
  }
  return report;
}
