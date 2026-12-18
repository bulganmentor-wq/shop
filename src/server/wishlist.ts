import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { wishlistItems } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/guards";

/** Product ids in the signed-in user's wishlist, newest first ([] for guests). */
export async function getWishlistIds(): Promise<number[]> {
  const user = await getSessionUser();
  if (!user) return [];
  const rows = await db
    .select({ productId: wishlistItems.productId })
    .from(wishlistItems)
    .where(eq(wishlistItems.userId, user.id))
    .orderBy(desc(wishlistItems.createdAt));
  return rows.map((r) => r.productId);
}
