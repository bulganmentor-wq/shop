"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { products, wishlistItems } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/guards";

export type WishlistResult = { ok: true; saved: boolean } | { ok: false; error: string; needsAuth?: boolean };

/** Adds or removes a product. Wishlist needs an account (guest → sign-in). */
export async function setWishlisted(productId: number, saved: boolean): Promise<WishlistResult> {
  const id = z.number().int().positive().safeParse(productId);
  if (!id.success || typeof saved !== "boolean") return { ok: false, error: "Буруу хүсэлт." };
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Хүслийн жагсаалтад нэмэхийн тулд нэвтэрнэ үү.", needsAuth: true };
  try {
    if (saved) {
      const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.id, id.data), eq(products.status, "active"))).limit(1);
      if (!p) return { ok: false, error: "Бараа олдсонгүй." };
      await db.insert(wishlistItems).values({ userId: user.id, productId: id.data }).onConflictDoNothing();
    } else {
      await db.delete(wishlistItems).where(and(eq(wishlistItems.userId, user.id), eq(wishlistItems.productId, id.data)));
    }
    return { ok: true, saved };
  } catch (e) {
    console.error("[wishlist] failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "Хадгалж чадсангүй. Дахин оролдоно уу." };
  }
}
