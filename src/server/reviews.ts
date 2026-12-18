import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { orderItems, orders, products, reviews } from "@/db/schema";
import { reviewAuthorName, type ReviewInput } from "@/lib/review";

/**
 * Reviews (PDF §9): only for a product the user received in a delivered order,
 * one per user and product (writing again updates it), published immediately,
 * byline "Hannah W.", product rating recomputed in the same transaction.
 */

type Exec = typeof db | Tx;

/** Product ids from the user's delivered orders. */
export async function reviewableProductIds(userId: string, exec: Exec = db): Promise<number[]> {
  const rows = await exec
    .selectDistinct({ productId: orderItems.productId })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.userId, userId), eq(orders.status, "delivered")));
  return rows.map((r) => r.productId).filter((id): id is number => id !== null);
}

export async function canReview(userId: string, productId: number, exec: Exec = db): Promise<boolean> {
  const [row] = await exec
    .select({ one: sql<number>`1` })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.userId, userId), eq(orders.status, "delivered"), eq(orderItems.productId, productId)))
    .limit(1);
  return Boolean(row);
}

/** Recomputes rating_avg / rating_count from the reviews table. */
export async function recomputeRatings(exec: Exec, productIds: number[]): Promise<void> {
  if (productIds.length === 0) return;
  await exec
    .update(products)
    .set({
      ratingAvg: sql`coalesce((select round(avg(${reviews.rating})::numeric, 2) from ${reviews} where ${reviews.productId} = ${products.id}), 0)`,
      ratingCount: sql`(select count(*)::int from ${reviews} where ${reviews.productId} = ${products.id})`,
    })
    .where(inArray(products.id, productIds));
}

export type ReviewResult = { ok: true; created: boolean } | { ok: false; error: string };

export async function upsertReview(
  user: { id: string; name: string; email: string },
  input: ReviewInput,
): Promise<ReviewResult> {
  return db.transaction(async (tx) => {
    if (!(await canReview(user.id, input.productId, tx))) {
      return { ok: false, error: "Зөвхөн хүргэгдсэн захиалгын бараанд сэтгэгдэл бичих боломжтой" } as const;
    }
    const [row] = await tx
      .insert(reviews)
      .values({
        productId: input.productId,
        userId: user.id,
        authorName: reviewAuthorName(user.name, user.email),
        rating: input.rating,
        title: input.title,
        body: input.body,
      })
      .onConflictDoUpdate({
        target: [reviews.userId, reviews.productId],
        set: {
          rating: input.rating,
          title: input.title,
          body: input.body,
          authorName: reviewAuthorName(user.name, user.email),
          updatedAt: sql`now()`,
        },
      })
      // xmax = 0 only for a freshly inserted row.
      .returning({ created: sql<boolean>`(xmax = 0)` });
    await recomputeRatings(tx, [input.productId]);
    return { ok: true, created: Boolean(row?.created) } as const;
  });
}

export type MyReview = { productId: number; rating: number; title: string; body: string };

export async function myReviews(userId: string, productIds: number[]): Promise<Record<number, MyReview>> {
  if (productIds.length === 0) return {};
  const rows = await db
    .select({ productId: reviews.productId, rating: reviews.rating, title: reviews.title, body: reviews.body })
    .from(reviews)
    .where(and(eq(reviews.userId, userId), inArray(reviews.productId, productIds)));
  return Object.fromEntries(rows.map((r) => [r.productId, r]));
}
