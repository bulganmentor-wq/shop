import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";

/**
 * Ownership-scoped order lookup. Every customer-facing order or payment query
 * goes through a userId filter like this one; a mismatch is indistinguishable
 * from "not found" (callers render a 404).
 */
export async function getOrderForUser(orderId: number, userId: string) {
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return null;
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);
  return order ?? null;
}

/** Parses "1042" or "ORD-1042" from a route param. */
export function parseOrderId(param: string): number | null {
  const m = /^(?:ORD-)?(\d{1,9})$/i.exec(param.trim());
  return m ? Number(m[1]) : null;
}
