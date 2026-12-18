import "server-only";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/db/rows";
import { ebarimtReceipts, orderEvents, orderItems, orders } from "@/db/schema";
import { STORE_NAME, orderNumber } from "@/lib/constants";
import { SETTLED } from "@/lib/order-state";
import { verify, VerifyError, type IssueReceiptBody } from "@/lib/verifymn";
import { alertAdmin } from "./ops";

/**
 * eBarimt receipts via Verify.MN (docs: verify.mn/docs/ebarimt-receipt.md).
 *
 * - `lottery` / `qrData` are never stored. They come back only in the first
 *   response, so receipts are issued inside the shopper's own request and
 *   handed straight to their browser.
 * - One active receipt per order (issuing | issued | unknown). Its amount must
 *   equal the order's net amount (total − refunded); a refund returns the
 *   receipt and, if money remains, issues a new one for the remainder.
 * - 424 / timeouts: status `unknown`, retried with the SAME key within 24 h.
 * - Shoppers who never open the page get their receipt from cron 24 h after
 *   payment (issuing one is a legal duty), without the lottery shown.
 */

type Order = typeof orders.$inferSelect;
type ReceiptRow = typeof ebarimtReceipts.$inferSelect;

export type ReceiptView = {
  ddtd: string;
  amountMnt: number;
  vat: number;
  lottery: string | null;
  qrData: string | null;
  date: string;
  org: boolean;
};

export type IssueResult =
  | { state: "issued"; receipt: ReceiptView }
  | { state: "already"; ddtd: string; shown: boolean }
  | { state: "pending" }
  | { state: "not_eligible" }
  | { state: "error"; message: string };

const ACTIVE = ["issuing", "issued", "unknown"] as const;
const errText = (e: unknown) => (e instanceof VerifyError ? `${e.status} ${e.code}` : e instanceof Error ? e.message : String(e));

export const netAmount = (o: Pick<Order, "totalMnt" | "refundedMnt">) => o.totalMnt - o.refundedMnt;

function eligible(o: Order) {
  return !o.isSeed && SETTLED.includes(o.status) && netAmount(o) > 0;
}

/** Deterministic body for a receipt row: same key → byte-identical request. */
async function bodyFor(o: Order, amountMnt: number): Promise<IssueReceiptBody> {
  const base: IssueReceiptBody = { amount: amountMnt, paymentCode: "BANK_TRANSFER_QPAY" };
  if (o.ebarimtType === "org" && o.ebarimtRegNo) base.customerRegNo = o.ebarimtRegNo;
  else if (o.ebarimtConsumerNo) base.consumerNo = o.ebarimtConsumerNo;

  if (amountMnt !== o.totalMnt) return { ...base, name: `${STORE_NAME} ${orderNumber(o.id)}` };
  const lines = await db
    .select({ name: orderItems.name, options: orderItems.options, qty: orderItems.qty, unitPrice: orderItems.unitPriceMnt })
    .from(orderItems)
    .where(eq(orderItems.orderId, o.id))
    .orderBy(asc(orderItems.id));
  const items = lines.map((l) => {
    const opts = [l.options.color, l.options.size].filter(Boolean).join(", ");
    return { name: (opts ? `${l.name} (${opts})` : l.name).slice(0, 100), qty: l.qty, unitPrice: l.unitPrice };
  });
  if (o.shippingMnt > 0) items.push({ name: "Хүргэлт", qty: 1, unitPrice: o.shippingMnt });
  const sum = items.reduce((a, i) => a + i.qty * i.unitPrice, 0);
  // Lines must add up to the amount; fall back to a single line if they don't (or >100 lines).
  if (sum !== amountMnt || items.length > 100) return { ...base, name: `${STORE_NAME} ${orderNumber(o.id)}` };
  return { ...base, items };
}

async function event(orderId: number, type: string, note?: string, actor = "system") {
  await db.insert(orderEvents).values({ orderId, type, note, actor });
}

/** Calls Verify.MN for one receipt row and records the outcome. */
async function attempt(row: ReceiptRow, o: Order, interactive: boolean): Promise<IssueResult> {
  await db.update(ebarimtReceipts).set({ attempts: sql`${ebarimtReceipts.attempts} + 1` }).where(eq(ebarimtReceipts.id, row.id));
  try {
    const r = await verify().issueReceipt(await bodyFor(o, row.amountMnt), row.idempotencyKey);
    const shown = interactive && r.lottery !== null ? new Date() : null;
    await db
      .update(ebarimtReceipts)
      .set({ status: "issued", ddtd: r.ddtd, vatMnt: r.vat, issuedAt: new Date(), shownAt: shown, error: null })
      .where(eq(ebarimtReceipts.id, row.id));
    if (row.status !== "issued") await event(o.id, "ebarimt_issued", `ДДТД ${r.ddtd}`);
    return {
      state: "issued",
      receipt: { ddtd: r.ddtd, amountMnt: r.amount, vat: r.vat, lottery: r.lottery, qrData: r.qrData, date: r.date, org: Boolean(row.receiptType === "org") },
    };
  } catch (e) {
    const retrySameKey =
      e instanceof VerifyError &&
      (e.status === 0 || e.status === 424 || e.status === 429 || e.status >= 500 || (e.status === 409 && e.code === "IDEMPOTENCY_IN_PROGRESS"));
    if (retrySameKey) {
      await db.update(ebarimtReceipts).set({ status: "unknown", error: errText(e) }).where(eq(ebarimtReceipts.id, row.id));
      return { state: "pending" };
    }
    await db.update(ebarimtReceipts).set({ status: "failed", error: errText(e).slice(0, 200) }).where(eq(ebarimtReceipts.id, row.id));
    await event(o.id, "ebarimt_failed", errText(e));
    await alertAdmin(`ebarimt_${e instanceof VerifyError ? e.code : "error"}`, String(o.id), o.id);
    return { state: "error", message: "eBarimt баримт гаргаж чадсангүй. Дэлгүүр шалгаад танд мэдэгдэнэ." };
  }
}

async function activeReceipt(orderId: number) {
  const [r] = await db
    .select()
    .from(ebarimtReceipts)
    .where(and(eq(ebarimtReceipts.orderId, orderId), inArray(ebarimtReceipts.status, [...ACTIVE])))
    .limit(1);
  return r ?? null;
}

/**
 * Issues (or resumes) the order's receipt for its current net amount.
 * `interactive`: called from the shopper's request; the lottery is returned to show.
 */
export async function issueForOrder(orderId: number, interactive: boolean): Promise<IssueResult> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o || !eligible(o)) return { state: "not_eligible" };
  const net = netAmount(o);

  const active = await activeReceipt(orderId);
  if (active?.status === "issued") {
    if (active.amountMnt === net) return { state: "already", ddtd: active.ddtd!, shown: active.shownAt !== null };
    return { state: "pending" }; // amount drifted (refund): syncReceipt fixes it
  }
  if (active) return attempt(active, o, interactive); // unknown / issuing: same key

  const [{ n }] = await db.select({ n: count() }).from(ebarimtReceipts).where(eq(ebarimtReceipts.orderId, orderId));
  const [row] = await db
    .insert(ebarimtReceipts)
    .values({
      orderId,
      idempotencyKey: `order-${orderId}-ebarimt-${Number(n) + 1}`,
      amountMnt: net,
      receiptType: o.ebarimtType === "org" && o.ebarimtRegNo ? "org" : "citizen",
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return { state: "pending" }; // a concurrent request is issuing it
  return attempt(row, o, interactive);
}

/** Cancels a receipt at eBarimt. Already-returned counts as done. */
async function returnRow(row: ReceiptRow, reason: string): Promise<boolean> {
  if (!row.ddtd) return false;
  try {
    await verify().returnReceipt(row.ddtd);
  } catch (e) {
    if (!(e instanceof VerifyError && e.code === "ALREADY_RETURNED")) {
      await db.update(ebarimtReceipts).set({ error: `return: ${errText(e)}`.slice(0, 200) }).where(eq(ebarimtReceipts.id, row.id));
      return false;
    }
  }
  await db.update(ebarimtReceipts).set({ status: "returned", returnedAt: new Date() }).where(eq(ebarimtReceipts.id, row.id));
  await event(row.orderId, "ebarimt_returned", `ДДТД ${row.ddtd} · ${reason}`);
  return true;
}

/**
 * Shopper asked to see the lottery again: it can't be re-fetched, so the receipt
 * is returned and issued again under a new key (2 × 20₮). Rate-limited by caller.
 */
export async function reissueForCustomer(orderId: number): Promise<IssueResult> {
  const active = await activeReceipt(orderId);
  if (active?.status === "issued" && !(await returnRow(active, "customer_reissue"))) {
    return { state: "error", message: "Одоогоор дахин гаргах боломжгүй байна. Түр хүлээгээд оролдоно уу." };
  }
  return issueForOrder(orderId, true);
}

/**
 * Makes the order's receipt match its net amount (after a refund): returns a
 * stale receipt and issues one for what is left, if anything.
 */
export async function syncReceipt(orderId: number): Promise<void> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o || o.isSeed) return;
  const active = await activeReceipt(orderId);
  const net = netAmount(o);
  if (active?.status === "issued" && active.amountMnt !== net) {
    if (!(await returnRow(active, "refund"))) return; // cron retries
  } else if (active) {
    if (active.status === "unknown" || active.status === "issuing") await attempt(active, o, false);
    return;
  }
  if (eligible(o)) await issueForOrder(orderId, false);
}

export type ReceiptReport = { retried: number; issued: number; synced: number; failed: number };

/** Cron: resolve unknown receipts, issue overdue ones, fix amounts after refunds. */
export async function reconcileReceipts(limit = 25): Promise<ReceiptReport> {
  const report: ReceiptReport = { retried: 0, issued: 0, synced: 0, failed: 0 };

  // 1. unknown / stuck receipts: same key within 24 h, then give up and alert.
  const stuck = await db
    .select()
    .from(ebarimtReceipts)
    .where(and(inArray(ebarimtReceipts.status, ["unknown", "issuing"]), sql`${ebarimtReceipts.createdAt} < now() - interval '1 minute'`))
    .orderBy(asc(ebarimtReceipts.createdAt))
    .limit(limit);
  for (const r of stuck) {
    if (r.createdAt.getTime() < Date.now() - 24 * 3600_000) {
      await db.update(ebarimtReceipts).set({ status: "failed", error: `${r.error ?? ""} · 24ц дотор шийдэгдсэнгүй`.slice(0, 200) }).where(eq(ebarimtReceipts.id, r.id));
      await alertAdmin("ebarimt_unresolved", String(r.orderId), r.orderId);
      report.failed++;
      continue;
    }
    const [o] = await db.select().from(orders).where(eq(orders.id, r.orderId));
    const res = await attempt(r, o, false);
    if (res.state === "issued") report.retried++;
  }

  // 2. paid > 24 h ago, no active receipt, no recent failure: issue silently.
  const due = await db.execute(sql`
    SELECT o.id FROM orders o
    WHERE o.is_seed = false
      AND o.status IN ('paid', 'processing', 'shipped', 'delivered', 'partially_refunded')
      AND o.total_mnt > o.refunded_mnt
      AND o.paid_at < now() - interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM ebarimt_receipts r WHERE r.order_id = o.id
        AND (r.status IN ('issuing', 'issued', 'unknown') OR (r.status = 'failed' AND r.created_at > now() - interval '6 hours')))
    ORDER BY o.paid_at LIMIT ${limit}`);
  for (const { id } of rowsOf(due)) {
    const res = await issueForOrder(Number(id), false);
    if (res.state === "issued") report.issued++;
    else if (res.state === "error") report.failed++;
  }

  // 3. issued receipts whose amount no longer matches the order (refunds).
  const drift = await db.execute(sql`
    SELECT r.order_id FROM ebarimt_receipts r JOIN orders o ON o.id = r.order_id
    WHERE r.status = 'issued' AND r.amount_mnt <> o.total_mnt - o.refunded_mnt LIMIT ${limit}`);
  for (const { order_id } of rowsOf(drift)) {
    await syncReceipt(Number(order_id));
    report.synced++;
  }
  return report;
}

/** For order pages: the latest receipt state (never lottery / qrData). */
export async function receiptStatus(orderId: number) {
  const [r] = await db
    .select({ status: ebarimtReceipts.status, ddtd: ebarimtReceipts.ddtd, amountMnt: ebarimtReceipts.amountMnt, shownAt: ebarimtReceipts.shownAt, issuedAt: ebarimtReceipts.issuedAt })
    .from(ebarimtReceipts)
    .where(eq(ebarimtReceipts.orderId, orderId))
    .orderBy(desc(ebarimtReceipts.id))
    .limit(1);
  return r ?? null;
}
