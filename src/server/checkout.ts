import "server-only";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orderEvents, orderItems, orders, payments } from "@/db/schema";
import { DELIVERY, FREE_SHIPPING_THRESHOLD_MNT, HOLD_MINUTES, MAX_ORDER_MNT, MIN_ORDER_MNT, UB_DISTRICTS, VAT_RATE } from "@/lib/constants";
import type { SessionUser } from "@/lib/auth/guards";
import { readCart, type Cart } from "./cart";
import { cancelPendingOrder, createInvoiceForPayment, failCheckout } from "./payments";

export const CheckoutInput = z
  .object({
    name: z.string().trim().min(2, "Нэрээ оруулна уу").max(80),
    phone: z.string().trim().regex(/^[0-9]{8}$/, "Утасны дугаар 8 оронтой байна"),
    district: z.enum(UB_DISTRICTS, { message: "Дүүргээ сонгоно уу" }),
    khoroo: z.string().trim().min(1, "Хороогоо оруулна уу").max(40),
    detail: z.string().trim().min(5, "Хаягаа дэлгэрэнгүй бичнэ үү").max(300),
    deliveryMethod: z.enum(["standard", "express"]),
    ebarimtType: z.enum(["citizen", "org"]),
    regNo: z.string().trim().optional(),
    consumerNo: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.ebarimtType === "org" && !/^[0-9]{7}$/.test(v.regNo ?? "")) {
      ctx.addIssue({ code: "custom", path: ["regNo"], message: "Байгууллагын регистр 7 оронтой байна" });
    }
    if (v.ebarimtType === "citizen" && v.consumerNo && !/^[0-9]{8}$/.test(v.consumerNo)) {
      ctx.addIssue({ code: "custom", path: ["consumerNo"], message: "eBarimt хэрэглэгчийн дугаар 8 оронтой байна" });
    }
  });
export type CheckoutInput = z.infer<typeof CheckoutInput>;

/** Free shipping over the threshold applies to standard delivery; express is always charged. */
export function shippingFor(method: keyof typeof DELIVERY, subtotal: number) {
  if (method === "standard" && subtotal >= FREE_SHIPPING_THRESHOLD_MNT) return 0;
  return DELIVERY[method].priceMnt;
}

export function cartHashOf(cart: Cart, input: CheckoutInput) {
  const lines = cart.lines.map((l) => `${l.variantId}:${l.qty}:${l.priceMnt}`).sort();
  const parts = [lines.join(","), input.deliveryMethod, input.name, input.phone, input.district, input.khoroo, input.detail, input.ebarimtType, input.regNo ?? "", input.consumerNo ?? ""];
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

export type PlaceOrderResult = { ok: true; orderId: number } | { ok: false; error: string };

class CheckoutError extends Error {}

const isUniqueViolation = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
};

/**
 * Checkout: re-price the cart from the DB, reserve stock and create the order +
 * payment in ONE transaction, then create the QPay invoice outside it.
 * The same cart (hash) within the hold window returns the existing order instead
 * of creating a second one; a changed cart cancels the old pending order first.
 */
export async function placeOrder(user: SessionUser, cartId: string | null, input: CheckoutInput): Promise<PlaceOrderResult> {
  const cart = await readCart(cartId);
  if (cart.lines.length === 0) return { ok: false, error: "Сагс хоосон байна." };
  const unavailable = cart.lines.find((l) => !l.available);
  if (unavailable) {
    return { ok: false, error: unavailable.stock > 0 ? `«${unavailable.name}» нөөцөд зөвхөн ${unavailable.stock} ширхэг үлдсэн.` : `«${unavailable.name}» дууссан байна.` };
  }

  const subtotal = cart.subtotalMnt;
  const shipping = shippingFor(input.deliveryMethod, subtotal);
  const total = subtotal + shipping;
  if (total < MIN_ORDER_MNT || total > MAX_ORDER_MNT) return { ok: false, error: "Захиалгын дүн QPay-ийн зөвшөөрөх хязгаараас гарсан байна." };
  const cartHash = cartHashOf(cart, input);

  // Existing live pending order for this user?
  const [existing] = await db
    .select({ id: orders.id, cartHash: orders.cartHash, holdExpiresAt: orders.holdExpiresAt })
    .from(orders)
    .where(and(eq(orders.userId, user.id), eq(orders.status, "pending")))
    .limit(1);
  if (existing) {
    const live = existing.holdExpiresAt && existing.holdExpiresAt.getTime() > Date.now();
    if (live && existing.cartHash === cartHash) return resume(existing.id);
    await cancelPendingOrder(existing.id, "customer", live ? "cart_changed" : "hold_expired");
  }

  let created: { orderId: number; paymentId: number };
  try {
    created = await db.transaction(async (tx) => {
      for (const l of cart.lines) {
        const r = await tx.execute(sql`UPDATE product_variants SET stock = stock - ${l.qty} WHERE id = ${l.variantId} AND stock >= ${l.qty} RETURNING stock`);
        const ok = (Array.isArray(r) ? r : (r as { rows: unknown[] }).rows).length > 0;
        if (!ok) throw new CheckoutError(`«${l.name}» нөөц хүрэлцэхгүй байна. Сагсаа шинэчилнэ үү.`);
      }
      const [o] = await tx
        .insert(orders)
        .values({
          userId: user.id,
          email: user.email,
          phone: input.phone,
          subtotalMnt: subtotal,
          shippingMnt: shipping,
          taxMnt: Math.round((total * VAT_RATE) / (1 + VAT_RATE)),
          totalMnt: total,
          deliveryMethod: input.deliveryMethod,
          shippingAddress: { name: input.name, phone: input.phone, district: input.district, khoroo: input.khoroo, detail: input.detail },
          cartHash,
          holdExpiresAt: sql`now() + make_interval(mins => ${HOLD_MINUTES})`,
          ebarimtType: input.ebarimtType,
          ebarimtRegNo: input.ebarimtType === "org" ? input.regNo : null,
          ebarimtConsumerNo: input.ebarimtType === "citizen" && input.consumerNo ? input.consumerNo : null,
        })
        .returning({ id: orders.id });
      await tx.insert(orderItems).values(
        cart.lines.map((l) => ({
          orderId: o.id,
          productId: l.productId,
          variantId: l.variantId,
          productSlug: l.slug,
          name: l.name,
          sku: l.sku,
          options: { color: l.color, size: l.size },
          imageUrl: l.image,
          unitPriceMnt: l.priceMnt,
          qty: l.qty,
        })),
      );
      await tx.insert(orderEvents).values({ orderId: o.id, type: "created", status: "pending", actor: "customer" });
      const [p] = await tx
        .insert(payments)
        .values({ orderId: o.id, idempotencyKey: `order-${o.id}-1`, amountMnt: total, status: "creating" })
        .returning({ id: payments.id });
      return { orderId: o.id, paymentId: p.id };
    });
  } catch (e) {
    if (e instanceof CheckoutError) return { ok: false, error: e.message };
    if (isUniqueViolation(e)) {
      // A concurrent submit of the same cart won the race: continue with its order.
      const [o] = await db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.userId, user.id), eq(orders.status, "pending"), eq(orders.cartHash, cartHash)))
        .limit(1);
      if (o) return resume(o.id);
    }
    throw e;
  }

  const res = await createInvoiceForPayment(created.paymentId, "checkout");
  if (!res.ok) {
    await failCheckout(created.paymentId, res.error);
    return { ok: false, error: "Төлбөрийн нэхэмжлэх үүсгэж чадсангүй. Түр хүлээгээд дахин оролдоно уу. Таны сагс хэвээр байна." };
  }
  return { ok: true, orderId: created.orderId };
}

/** Same cart again: continue with its invoice (create it if a previous attempt crashed). */
async function resume(orderId: number): Promise<PlaceOrderResult> {
  const [p] = await db
    .select({ id: payments.id, status: payments.status })
    .from(payments)
    .where(eq(payments.orderId, orderId))
    .orderBy(sql`${payments.id} desc`)
    .limit(1);
  if (p?.status === "creating") {
    const res = await createInvoiceForPayment(p.id, "checkout");
    if (!res.ok) {
      await failCheckout(p.id, res.error);
      return { ok: false, error: "Төлбөрийн нэхэмжлэх үүсгэж чадсангүй. Түр хүлээгээд дахин оролдоно уу." };
    }
  }
  return { ok: true, orderId };
}
