import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/db/rows";
import { QPAY_FEE_RATE, VERIFY_REVENUE_RATE, orderNumber } from "@/lib/constants";
import { STATUS_LABELS } from "@/lib/order-state";
import type { OrderStatus } from "@/db/schema";

/**
 * Daily reconciliation export: every order paid in [from, to] (Ulaanbaatar
 * dates), with the QPay invoice, 2% fee, Verify.MN balance share, refunds and
 * the active eBarimt ДДТД. Excel-friendly (UTF-8 BOM, CRLF).
 */
export type FinanceRow = {
  id: number;
  paid_at: string;
  status: OrderStatus;
  email: string;
  total_mnt: number;
  refunded_mnt: number;
  invoice_id: string | null;
  ddtd: string | null;
  refund_refs: string | null;
};

export async function financeRows(from: string, to: string): Promise<FinanceRow[]> {
  const r = await db.execute(sql`
    SELECT o.id, to_char(o.paid_at AT TIME ZONE 'Asia/Ulaanbaatar', 'YYYY-MM-DD HH24:MI') AS paid_at,
      o.status, o.email, o.total_mnt, o.refunded_mnt,
      (SELECT p.invoice_id FROM payments p WHERE p.order_id = o.id AND p.status IN ('paid', 'paid_needs_refund') ORDER BY p.id DESC LIMIT 1) AS invoice_id,
      (SELECT e.ddtd FROM ebarimt_receipts e WHERE e.order_id = o.id AND e.status = 'issued' ORDER BY e.id DESC LIMIT 1) AS ddtd,
      (SELECT string_agg(f.bank_reference, ' ' ORDER BY f.id) FROM refunds f WHERE f.order_id = o.id) AS refund_refs
    FROM orders o
    WHERE o.paid_at IS NOT NULL
      AND o.paid_at >= (${from}::date)::timestamp AT TIME ZONE 'Asia/Ulaanbaatar'
      AND o.paid_at < ((${to}::date) + 1)::timestamp AT TIME ZONE 'Asia/Ulaanbaatar'
    ORDER BY o.paid_at`);
  return rowsOf<FinanceRow>(r).map((x) => ({ ...x, id: Number(x.id), total_mnt: Number(x.total_mnt), refunded_mnt: Number(x.refunded_mnt) }));
}

/** Cells starting with = + - @ would run as formulas in Excel: prefix them. */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function financeCsv(rows: FinanceRow[]): string {
  const header = [
    "Захиалга",
    "Төлсөн огноо",
    "Төлөв",
    "Имэйл",
    "Нийт дүн ₮",
    "QPay хураамж 2% ₮",
    "Данс руу орох ₮",
    "Verify.MN үлдэгдэлд 0.6% ₮",
    "Буцаасан ₮",
    "Цэвэр орлого ₮",
    "QPay invoiceId",
    "Буцаалтын гүйлгээ",
    "eBarimt ДДТД",
  ];
  const lines = rows.map((r) => {
    const fee = Math.round(r.total_mnt * QPAY_FEE_RATE);
    const share = Math.round(r.total_mnt * VERIFY_REVENUE_RATE);
    return [
      orderNumber(r.id),
      r.paid_at,
      STATUS_LABELS[r.status],
      r.email,
      r.total_mnt,
      fee,
      r.total_mnt - fee,
      share,
      r.refunded_mnt,
      r.total_mnt - fee - r.refunded_mnt,
      r.invoice_id,
      r.refund_refs,
      r.ddtd,
    ]
      .map(csvCell)
      .join(",");
  });
  return "\uFEFF" + [header.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}
