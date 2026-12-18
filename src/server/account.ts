import "server-only";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { authUsers } from "@/db/auth-schema";
import { orderEvents, orderItems, orders, reviews, type OrderStatus } from "@/db/schema";
import { recomputeRatings } from "./reviews";

/** Account pages. Every query is scoped by userId (ownership). */

export type OrderSummary = {
  id: number;
  status: OrderStatus;
  totalMnt: number;
  createdAt: Date;
  holdExpiresAt: Date | null;
  itemCount: number;
  /** Pending with the stock hold still running: can go back to the pay page. */
  payable: boolean;
  firstItem: { name: string; imageUrl: string | null } | null;
};

export async function listOrders(userId: string, limit = 50): Promise<OrderSummary[]> {
  const rows = await db
    .select({
      id: orders.id,
      status: orders.status,
      totalMnt: orders.totalMnt,
      createdAt: orders.createdAt,
      holdExpiresAt: orders.holdExpiresAt,
    })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const items = await db
    .select({ orderId: orderItems.orderId, name: orderItems.name, imageUrl: orderItems.imageUrl, qty: orderItems.qty })
    .from(orderItems)
    .where(inArray(orderItems.orderId, ids))
    .orderBy(asc(orderItems.id));
  const byOrder = new Map<number, typeof items>();
  for (const it of items) byOrder.set(it.orderId, [...(byOrder.get(it.orderId) ?? []), it]);

  const now = Date.now();
  return rows.map((r) => {
    const its = byOrder.get(r.id) ?? [];
    return {
      ...r,
      payable: isPayable(r, now),
      itemCount: its.reduce((n, i) => n + i.qty, 0),
      firstItem: its[0] ? { name: its[0].name, imageUrl: its[0].imageUrl } : null,
    };
  });
}

export const isPayable = (o: { status: OrderStatus; holdExpiresAt: Date | null }, now = Date.now()) =>
  o.status === "pending" && (!o.holdExpiresAt || o.holdExpiresAt.getTime() > now);

/** Shipping address of the most recent order (shown on the account page). */
export async function lastAddress(userId: string) {
  const [row] = await db
    .select({ address: orders.shippingAddress })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(1);
  return row?.address ?? null;
}

export async function orderCount(userId: string): Promise<number> {
  const [r] = await db.select({ n: count() }).from(orders).where(eq(orders.userId, userId));
  return Number(r?.n ?? 0);
}

/** Order lines + when each fulfilment step happened (from order_events). */
export async function orderDetail(orderId: number, userId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);
  if (!order) return null;
  const [items, steps] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id)),
    db
      .select({ status: orderEvents.status, at: sql<Date>`min(${orderEvents.createdAt})` })
      .from(orderEvents)
      .where(
        and(
          eq(orderEvents.orderId, orderId),
          inArray(orderEvents.status, ["paid", "processing", "shipped", "delivered", "cancelled", "refunded", "partially_refunded"]),
        ),
      )
      .groupBy(orderEvents.status),
  ]);
  const stepAt: Partial<Record<OrderStatus, Date>> = {};
  for (const s of steps) if (s.status) stepAt[s.status] = new Date(s.at);
  if (order.paidAt && !stepAt.paid) stepAt.paid = order.paidAt;
  return { order, items, stepAt, payable: isPayable(order) };
}

/**
 * Deletes the account (PDF §9): the neon_auth.user row goes, and with it (by
 * ON DELETE CASCADE) sessions, cart, wishlist and reviews. Orders stay, with
 * user_id set to NULL, for accounting. Ratings of reviewed products are
 * recomputed in the same transaction.
 */
export async function deleteAccount(userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const reviewed = await tx.select({ productId: reviews.productId }).from(reviews).where(eq(reviews.userId, userId));
    await tx.delete(authUsers).where(eq(authUsers.id, userId));
    await recomputeRatings(
      tx,
      reviewed.map((r) => r.productId),
    );
  });
}
