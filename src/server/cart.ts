import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { cartItems, carts, categories, products, productVariants } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/guards";
import { MAX_LINE_QTY } from "@/lib/constants";
import { mergeGuestCart } from "./cart-merge";

export const CART_COOKIE = "cart_id";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CartLine = {
  variantId: number;
  sku: string;
  qty: number;
  productId: number;
  slug: string;
  name: string;
  categoryName: string;
  color: string | null;
  size: string | null;
  priceMnt: number;
  stock: number;
  image: string | null;
  /** false when the product was archived or the variant sold out since it was added. */
  available: boolean;
};

export type Cart = { lines: CartLine[]; count: number; subtotalMnt: number };

export const EMPTY_CART: Cart = { lines: [], count: 0, subtotalMnt: 0 };

async function guestCookie(): Promise<string | null> {
  const v = (await cookies()).get(CART_COOKIE)?.value;
  return v && UUID_RE.test(v) ? v : null;
}

/**
 * The current cart id. Signed-in users get their own cart; a guest cart left in
 * the cookie is merged into it the first time we see them signed in.
 * Safe to call during render (DB writes only; cookies are not modified here).
 */
export async function currentCartId(): Promise<string | null> {
  const [user, guest] = await Promise.all([getSessionUser(), guestCookie()]);
  if (user) return mergeGuestCart(db, guest, user.id);
  if (!guest) return null;
  const [row] = await db
    .select({ id: carts.id })
    .from(carts)
    .where(and(eq(carts.id, guest), sql`${carts.userId} IS NULL`))
    .limit(1);
  return row?.id ?? null;
}

/**
 * Cart id for a write (server actions only): creates the cart when needed,
 * sets the guest cookie, and clears a stale cookie after a merge.
 */
export async function cartIdForWrite(): Promise<string> {
  const jar = await cookies();
  const user = await getSessionUser();
  const id = await currentCartId();
  if (user) {
    if (jar.get(CART_COOKIE)) jar.delete(CART_COOKIE);
    if (id) return id;
    const [created] = await db
      .insert(carts)
      .values({ userId: user.id })
      .onConflictDoUpdate({ target: carts.userId, set: { updatedAt: sql`now()` } })
      .returning({ id: carts.id });
    return created.id;
  }
  if (id) return id;
  const [created] = await db.insert(carts).values({}).returning({ id: carts.id });
  jar.set(CART_COOKIE, created.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: CART_COOKIE_MAX_AGE,
  });
  return created.id;
}

/** Lines re-priced from the database on every read: the client never supplies prices. */
export async function readCart(cartId: string | null): Promise<Cart> {
  if (!cartId) return EMPTY_CART;
  const rows = await db
    .select({
      variantId: cartItems.variantId,
      sku: productVariants.sku,
      qty: cartItems.qty,
      productId: products.id,
      slug: products.slug,
      name: products.name,
      status: products.status,
      categoryName: categories.name,
      colors: products.colors,
      color: productVariants.color,
      size: productVariants.size,
      priceMnt: productVariants.priceMnt,
      stock: productVariants.stock,
      image: sql<string | null>`(SELECT url FROM product_media m WHERE m.product_id = ${products.id} AND m.type = 'image' ORDER BY m.position LIMIT 1)`,
    })
    .from(cartItems)
    .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(eq(cartItems.cartId, cartId))
    .orderBy(asc(cartItems.addedAt), asc(cartItems.variantId));

  const lines: CartLine[] = rows.map((r) => ({
    variantId: r.variantId,
    sku: r.sku,
    qty: r.qty,
    productId: r.productId,
    slug: r.slug,
    name: r.name,
    categoryName: r.categoryName,
    color: r.color,
    size: r.size,
    priceMnt: r.priceMnt,
    stock: r.stock,
    image: r.colors.find((c) => c.name === r.color)?.image ?? r.image,
    available: r.status === "active" && r.stock >= r.qty,
  }));
  const live = lines.filter((l) => l.available);
  return {
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotalMnt: live.reduce((s, l) => s + l.priceMnt * l.qty, 0),
  };
}

export async function getCart(): Promise<Cart> {
  return readCart(await currentCartId());
}

export class CartError extends Error {}

/** Active variant with stock, or throws a user-facing error. */
export async function purchasableVariant(variantId: number) {
  const [v] = await db
    .select({ id: productVariants.id, stock: productVariants.stock, status: products.status })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(eq(productVariants.id, variantId))
    .limit(1);
  if (!v || v.status !== "active") throw new CartError("Энэ бараа одоо зарагдахгүй байна.");
  if (v.stock <= 0) throw new CartError("Энэ бараа дууссан байна.");
  return v;
}

export const clampQty = (qty: number, stock: number) => Math.max(1, Math.min(MAX_LINE_QTY, stock, Math.floor(qty)));
