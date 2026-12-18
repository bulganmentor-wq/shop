import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/db/rows";
import { orderEvents, orderItems, orders, productVariants, refunds, type OrderStatus, type RefundRestockLine } from "@/db/schema";
import { formatMnt } from "@/lib/format";
import { canAdminTransition, REFUNDABLE, SETTLED, STATUS_LABELS } from "@/lib/order-state";
import { syncReceipt } from "./ebarimt";
import { queueEmail } from "./ops";
import { cancelPendingOrder } from "./payments";
import { stockChanged } from "./stock-cache";

/**
 * Admin order operations. Callers (server actions) authorise with requireAdmin
 * and validate input with zod; these functions enforce the business rules:
 * the state machine, stock, refund limits.
 */

export type OpResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): OpResult => ({ ok: false, error });
const actorOf = (adminId: string) => `admin:${adminId}`;

export type StatusChange = {
  to: OrderStatus;
  carrier?: string | null;
  trackingNumber?: string | null;
  note?: string | null;
  /** Email the shopper (shipped / delivered). */
  notify?: boolean;
};

/**
 * Moves an order along the fulfilment path. `paid` and refund statuses are never
 * accepted here; cancelling is only possible before payment and restores stock.
 */
export async function updateOrderStatus(orderId: number, change: StatusChange, adminId: string): Promise<OpResult> {
  const [current] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!current) return fail("Захиалга олдсонгүй");
  if (!canAdminTransition(current.status, change.to)) {
    return fail(`«${STATUS_LABELS[current.status]}» төлөвөөс «${STATUS_LABELS[change.to]}» руу шилжүүлэх боломжгүй`);
  }

  if (change.to === "cancelled") {
    const ok = await cancelPendingOrder(orderId, actorOf(adminId), change.note?.trim() || "admin_cancelled");
    return ok ? { ok: true } : fail("Захиалгын төлөв өөрчлөгдсөн байна. Хуудсаа шинэчилнэ үү.");
  }

  const carrier = change.carrier?.trim() || null;
  const tracking = change.trackingNumber?.trim() || null;
  if (change.to === "shipped" && !carrier) return fail("Илгээхдээ тээвэрлэгчийг заавал оруулна");

  const done = await db.transaction(async (tx) => {
    const [o] = await tx
      .update(orders)
      .set({
        status: change.to,
        ...(carrier ? { carrier } : {}),
        ...(tracking ? { trackingNumber: tracking } : {}),
        updatedAt: sql`now()`,
      })
      // Conditional on the status we validated: a concurrent change wins, this one fails.
      .where(and(eq(orders.id, orderId), eq(orders.status, current.status)))
      .returning({ id: orders.id });
    if (!o) return false;
    const details = [change.to === "shipped" && carrier ? `${carrier}${tracking ? ` · ${tracking}` : ""}` : null, change.note?.trim() || null].filter(Boolean).join(" · ");
    await tx.insert(orderEvents).values({ orderId, type: "status_changed", status: change.to, actor: actorOf(adminId), note: details || null });
    return true;
  });
  if (!done) return fail("Захиалгын төлөв өөрчлөгдсөн байна. Хуудсаа шинэчилнэ үү.");

  if (change.notify && (change.to === "shipped" || change.to === "delivered")) {
    await notify(orderId, `order.${change.to}`, adminId);
  }
  return { ok: true };
}

/** Queues a shopper email and logs it honestly as queued (not "sent"). */
async function notify(orderId: number, type: "order.shipped" | "order.delivered" | "order.confirmation" | "order.refunded", adminId: string, dedupeSuffix = "") {
  const [o] = await db.select({ email: orders.email }).from(orders).where(eq(orders.id, orderId));
  const queued = await queueEmail(type, `${type}:${orderId}${dedupeSuffix}`, o?.email, orderId);
  await db.insert(orderEvents).values({
    orderId,
    type: queued ? "email_queued" : "email_skipped",
    actor: actorOf(adminId),
    note: `${type}${queued ? "" : " (хаяг хүчингүй эсвэл аль хэдийн илгээх дараалалд байна)"}`,
  });
}

/** Edits carrier / tracking without changing the status. */
export async function updateTracking(orderId: number, carrier: string | null, trackingNumber: string | null, adminId: string): Promise<OpResult> {
  const c = carrier?.trim() || null;
  const t = trackingNumber?.trim() || null;
  const [o] = await db.update(orders).set({ carrier: c, trackingNumber: t, updatedAt: sql`now()` }).where(eq(orders.id, orderId)).returning({ id: orders.id });
  if (!o) return fail("Захиалга олдсонгүй");
  await db.insert(orderEvents).values({ orderId, type: "tracking_updated", actor: actorOf(adminId), note: [c, t].filter(Boolean).join(" · ") || "арилгасан" });
  return { ok: true };
}

export async function resendConfirmation(orderId: number, adminId: string): Promise<OpResult> {
  const [o] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId));
  if (!o) return fail("Захиалга олдсонгүй");
  if (!SETTLED.includes(o.status)) return fail("Зөвхөн төлөгдсөн захиалгад баталгаа илгээнэ");
  await notify(orderId, "order.confirmation", adminId, `:resend:${Date.now()}`);
  return { ok: true };
}

// ─── Refunds ────────────────────────────────────────────────────────────────
export type RefundInput = {
  orderId: number;
  amountMnt: number;
  bankReference: string;
  reason: string;
  restock: RefundRestockLine[];
  notify: boolean;
};

/**
 * Records a refund the admin has ALREADY transferred by bank (Verify.MN / QPay
 * cannot refund). Locks the order row so concurrent refunds can't exceed the
 * remaining amount; bank references are unique; selected lines go back to stock.
 *
 * A cancelled order whose late payment could not be honoured
 * (`paid_needs_refund`) can be refunded too.
 */
export async function recordRefund(input: RefundInput, adminId: string): Promise<OpResult & { refundId?: number }> {
  const ref = input.bankReference.trim();
  if (!Number.isSafeInteger(input.amountMnt) || input.amountMnt <= 0) return fail("Буцаах дүн буруу");
  if (!ref) return fail("Банкны гүйлгээний дугаар заавал");

  let result: OpResult & { refundId?: number };
  try {
    result = await db.transaction(async (tx) => {
      const [o] = await tx.select().from(orders).where(eq(orders.id, input.orderId)).for("update");
      if (!o) return fail("Захиалга олдсонгүй");

      const latePaid =
        o.status === "cancelled" &&
        rowsOf(await tx.execute(sql`SELECT 1 FROM payments WHERE order_id = ${o.id} AND status = 'paid_needs_refund' LIMIT 1`)).length > 0;
      if (!REFUNDABLE.includes(o.status) && !latePaid) return fail(`«${STATUS_LABELS[o.status]}» захиалгад буцаалт бүртгэх боломжгүй`);

      const remaining = o.totalMnt - o.refundedMnt;
      if (input.amountMnt > remaining) return fail(`Буцаах дүн үлдэгдэл ${formatMnt(remaining)}-өөс их байна`);

      const [dup] = await tx.select({ id: refunds.id }).from(refunds).where(eq(refunds.bankReference, ref)).limit(1);
      if (dup) return fail("Энэ гүйлгээний дугаараар буцаалт аль хэдийн бүртгэгдсэн");

      // Restock: never more than ordered minus already restocked.
      const restock = input.restock.filter((l) => l.qty > 0);
      for (const line of restock) {
        const r = await tx.execute(sql`
          UPDATE order_items SET restocked_qty = restocked_qty + ${line.qty}
          WHERE id = ${line.orderItemId} AND order_id = ${o.id} AND restocked_qty + ${line.qty} <= qty AND variant_id IS NOT NULL
          RETURNING variant_id`);
        const row = rowsOf<{ variant_id: number }>(r)[0];
        if (!row) throw new RefundRuleError("Нөөцөд буцаах тоо захиалсан тооноос хэтэрлээ");
        await tx.update(productVariants).set({ stock: sql`${productVariants.stock} + ${line.qty}` }).where(eq(productVariants.id, row.variant_id));
      }

      const refunded = o.refundedMnt + input.amountMnt;
      const full = refunded === o.totalMnt;
      const status: OrderStatus = full ? "refunded" : latePaid ? "cancelled" : "partially_refunded";
      await tx.update(orders).set({ refundedMnt: refunded, status, updatedAt: sql`now()` }).where(eq(orders.id, o.id));
      if (latePaid && full) {
        await tx.execute(sql`UPDATE payments SET error = 'refunded', updated_at = now() WHERE order_id = ${o.id} AND status = 'paid_needs_refund'`);
      }
      const [r] = await tx
        .insert(refunds)
        .values({ orderId: o.id, amountMnt: input.amountMnt, reason: input.reason.trim(), bankReference: ref, restock, createdBy: adminId })
        .returning({ id: refunds.id });
      await tx.insert(orderEvents).values({
        orderId: o.id,
        type: "refunded",
        status,
        actor: actorOf(adminId),
        note: `${formatMnt(input.amountMnt)} · ${ref}${input.reason.trim() ? ` · ${input.reason.trim()}` : ""}`,
      });
      return { ok: true as const, refundId: r.id };
    });
  } catch (e) {
    if (e instanceof RefundRuleError) return fail(e.message);
    if (isUniqueViolation(e)) return fail("Энэ гүйлгээний дугаараар буцаалт аль хэдийн бүртгэгдсэн");
    throw e;
  }

  if (result.ok) {
    if (input.restock.some((l) => l.qty > 0)) stockChanged();
    if (input.notify) await notify(input.orderId, "order.refunded", adminId, `:${result.refundId}`);
    try {
      await syncReceipt(input.orderId);
    } catch (e) {
      console.error("[refund] ebarimt sync failed; cron retries", { orderId: input.orderId, error: e instanceof Error ? e.message : e });
    }
  }
  return result;
}

class RefundRuleError extends Error {}

export function isUniqueViolation(e: unknown): boolean {
  for (let x: unknown = e; x; x = (x as { cause?: unknown }).cause) {
    if ((x as { code?: string }).code === "23505") return true;
  }
  return false;
}

/** For the refund dialog: lines still eligible for restock. */
export async function restockableLines(orderId: number) {
  return db
    .select({ id: orderItems.id, name: orderItems.name, options: orderItems.options, qty: orderItems.qty, restockedQty: orderItems.restockedQty, variantId: orderItems.variantId })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
}
