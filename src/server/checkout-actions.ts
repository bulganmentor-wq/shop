"use server";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, payments } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/guards";
import { env } from "@/lib/env";
import { mockPayInvoice } from "@/lib/verifymn";
import { currentCartId } from "./cart";
import { CheckoutInput, placeOrder } from "./checkout";
import { rateLimit } from "./ops";
import { cancelPendingOrder, markPaid } from "./payments";

export type CheckoutActionResult =
  | { ok: true; orderId: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export async function placeOrderAction(raw: Record<string, string>): Promise<CheckoutActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Нэвтэрсний дараа захиалга өгнө үү." };
  if (!(await rateLimit(`checkout:${user.id}`, 10, 600))) return { ok: false, error: "Хэт олон оролдлого. Хэдэн минутын дараа дахин оролдоно уу." };

  const parsed = CheckoutInput.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, error: "Мэдээллээ шалгана уу.", fieldErrors };
  }
  try {
    return await placeOrder(user, await currentCartId(), parsed.data);
  } catch (e) {
    console.error("[checkout] failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "Захиалга үүсгэж чадсангүй. Дахин оролдоно уу." };
  }
}

/** Customer cancels their own pending order (stock returns immediately). */
export async function cancelOrderAction(orderId: number): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user || !Number.isSafeInteger(orderId)) return { ok: false };
  const [o] = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, user.id))).limit(1);
  if (!o) return { ok: false };
  return { ok: await cancelPendingOrder(orderId, "customer", "customer_cancelled") };
}

/** DEV ONLY (VERIFY_MN_MODE=mock, never production): simulate paying the invoice. */
export async function mockPayAction(orderId: number): Promise<{ ok: boolean }> {
  if (env().VERIFY_MN_MODE !== "mock" || process.env.VERCEL_ENV === "production") return { ok: false };
  const user = await getSessionUser();
  if (!user) return { ok: false };
  const [p] = await db
    .select({ invoiceId: payments.invoiceId })
    .from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(eq(payments.orderId, orderId), eq(orders.userId, user.id)))
    .orderBy(desc(payments.id))
    .limit(1);
  if (!p?.invoiceId) return { ok: false };
  mockPayInvoice(p.invoiceId);
  await markPaid(orderId, "poll");
  return { ok: true };
}
