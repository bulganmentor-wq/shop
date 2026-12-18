"use server";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cartItems, carts } from "@/db/schema";
import { MAX_LINE_QTY } from "@/lib/constants";
import { CartError, cartIdForWrite, clampQty, purchasableVariant, readCart, type Cart } from "./cart";

export type CartResult = { ok: true; cart: Cart; message?: string } | { ok: false; error: string; cart?: Cart };

const VariantId = z.number().int().positive();
const Qty = z.number().int().min(0).max(MAX_LINE_QTY);

async function run(fn: (cartId: string) => Promise<string | void>): Promise<CartResult> {
  let cartId: string | undefined;
  try {
    cartId = await cartIdForWrite();
    const message = await fn(cartId);
    await db.update(carts).set({ updatedAt: sql`now()` }).where(eq(carts.id, cartId));
    return { ok: true, cart: await readCart(cartId), message: message || undefined };
  } catch (e) {
    const error = e instanceof CartError ? e.message : "Сагсыг шинэчилж чадсангүй. Дахин оролдоно уу.";
    if (!(e instanceof CartError)) console.error("[cart] action failed", e instanceof Error ? e.message : e);
    return { ok: false, error, cart: cartId ? await readCart(cartId).catch(() => undefined) : undefined };
  }
}

/** Adds qty of a variant (total per line capped at stock and 99). */
export async function addToCart(variantId: number, qty = 1): Promise<CartResult> {
  const v = VariantId.safeParse(variantId);
  const q = Qty.safeParse(qty);
  if (!v.success || !q.success || q.data < 1) return { ok: false, error: "Буруу хүсэлт." };
  return run(async (cartId) => {
    const variant = await purchasableVariant(v.data);
    const cap = Math.min(MAX_LINE_QTY, variant.stock);
    const [row] = await db
      .insert(cartItems)
      .values({ cartId, variantId: v.data, qty: clampQty(q.data, cap) })
      .onConflictDoUpdate({
        target: [cartItems.cartId, cartItems.variantId],
        set: { qty: sql`LEAST(${cartItems.qty} + ${q.data}, ${cap})` },
      })
      .returning({ qty: cartItems.qty });
    if (row && row.qty >= cap && cap < MAX_LINE_QTY) return `Нөөцөд зөвхөн ${cap} ширхэг байна.`;
  });
}

/** Sets a line's quantity; 0 removes it. */
export async function setCartQty(variantId: number, qty: number): Promise<CartResult> {
  const v = VariantId.safeParse(variantId);
  const q = Qty.safeParse(qty);
  if (!v.success || !q.success) return { ok: false, error: "Буруу хүсэлт." };
  return run(async (cartId) => {
    const where = and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, v.data));
    if (q.data === 0) {
      await db.delete(cartItems).where(where);
      return;
    }
    const variant = await purchasableVariant(v.data);
    const next = clampQty(q.data, variant.stock);
    await db.update(cartItems).set({ qty: next }).where(where);
    if (next < q.data) return `Нөөцөд зөвхөн ${next} ширхэг байна.`;
  });
}

export async function removeFromCart(variantId: number): Promise<CartResult> {
  return setCartQty(variantId, 0);
}
