"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/guards";
import { orderStatus } from "@/db/schema";
import { recordRefund, resendConfirmation, updateOrderStatus, updateTracking, type OpResult } from "./admin-orders";
import { ProductInput, saveProduct, setProductStatus, setVariantStock, type SaveResult } from "./admin-products";
import { CATALOG_TAG } from "./catalog";
import { syncReceipt } from "./ebarimt";

/**
 * Admin server actions. Each one re-checks the admin role (layouts don't
 * authorise) and validates its input with zod before touching the database.
 */

async function admin() {
  const u = await getSessionUser();
  return u?.isAdmin ? u : null;
}
const DENIED = { ok: false as const, error: "Эрх хүрэлцэхгүй. Дахин нэвтэрнэ үү." };
const INVALID = { ok: false as const, error: "Оруулсан мэдээлэл буруу байна" };
const orderId = z.number().int().positive();

// ─── Orders ─────────────────────────────────────────────────────────────────
const StatusInput = z.object({
  orderId,
  to: z.enum(orderStatus.enumValues),
  carrier: z.string().max(80).nullish(),
  trackingNumber: z.string().max(80).nullish(),
  note: z.string().max(300).nullish(),
  notify: z.boolean().optional(),
});

export async function changeOrderStatusAction(raw: z.input<typeof StatusInput>): Promise<OpResult> {
  const a = await admin();
  if (!a) return DENIED;
  const p = StatusInput.safeParse(raw);
  if (!p.success) return INVALID;
  const { orderId: id, ...change } = p.data;
  const r = await updateOrderStatus(id, change, a.id);
  if (r.ok && change.to === "cancelled") updateTag(CATALOG_TAG); // stock returned
  else refresh();
  return r;
}

const TrackingInput = z.object({ orderId, carrier: z.string().max(80).nullable(), trackingNumber: z.string().max(80).nullable() });
export async function updateTrackingAction(raw: z.input<typeof TrackingInput>): Promise<OpResult> {
  const a = await admin();
  if (!a) return DENIED;
  const p = TrackingInput.safeParse(raw);
  if (!p.success) return INVALID;
  const r = await updateTracking(p.data.orderId, p.data.carrier, p.data.trackingNumber, a.id);
  refresh();
  return r;
}

export async function resendConfirmationAction(id: number): Promise<OpResult> {
  const a = await admin();
  if (!a) return DENIED;
  if (!orderId.safeParse(id).success) return INVALID;
  const r = await resendConfirmation(id, a.id);
  refresh();
  return r;
}

const RefundInput = z.object({
  orderId,
  amountMnt: z.number().int().positive("Дүн 0-ээс их"),
  bankReference: z.string().trim().min(3, "Гүйлгээний дугаар заавал").max(80),
  reason: z.string().trim().max(300),
  restock: z.array(z.object({ orderItemId: z.number().int().positive(), qty: z.number().int().min(0).max(999) })).max(100),
  notify: z.boolean(),
});
export async function recordRefundAction(raw: z.input<typeof RefundInput>): Promise<OpResult> {
  const a = await admin();
  if (!a) return DENIED;
  const p = RefundInput.safeParse(raw);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? INVALID.error };
  const r = await recordRefund(p.data, a.id);
  if (r.ok && p.data.restock.some((l) => l.qty > 0)) updateTag(CATALOG_TAG);
  else refresh();
  return r.ok ? { ok: true } : r;
}

/** Retries / fixes the order's eBarimt receipt now (silently; the shopper sees it in their account). */
export async function syncReceiptAction(id: number): Promise<OpResult> {
  const a = await admin();
  if (!a) return DENIED;
  if (!orderId.safeParse(id).success) return INVALID;
  try {
    await syncReceipt(id);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "eBarimt алдаа" };
  }
  refresh();
  return { ok: true };
}

// ─── Products & inventory ───────────────────────────────────────────────────
export async function saveProductAction(raw: ProductInput): Promise<SaveResult & { fieldErrors?: Record<string, string> }> {
  const a = await admin();
  if (!a) return DENIED;
  const p = ProductInput.safeParse(raw);
  if (!p.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of p.error.issues) fieldErrors[i.path.join(".")] ??= i.message;
    return { ok: false, error: p.error.issues[0]?.message ?? INVALID.error, fieldErrors };
  }
  const r = await saveProduct(p.data);
  if (r.ok) updateTag(CATALOG_TAG);
  return r;
}

export async function setProductStatusAction(id: number, status: "draft" | "active" | "archived"): Promise<OpResult> {
  const a = await admin();
  if (!a) return DENIED;
  if (!orderId.safeParse(id).success || !["draft", "active", "archived"].includes(status)) return INVALID;
  const r = await setProductStatus(id, status);
  if (!r) return { ok: false, error: "Бараа олдсонгүй" };
  updateTag(CATALOG_TAG);
  return { ok: true };
}

const StockInput = z.object({ variantId: z.number().int().positive(), expected: z.number().int().min(0), stock: z.number().int().min(0).max(1_000_000) });
export async function setStockAction(raw: z.input<typeof StockInput>) {
  const a = await admin();
  if (!a) return DENIED;
  const p = StockInput.safeParse(raw);
  if (!p.success) return { ok: false as const, error: "Нөөц 0-ээс их бүхэл тоо байна" };
  const r = await setVariantStock(p.data.variantId, p.data.expected, p.data.stock);
  if (r.ok) updateTag(CATALOG_TAG);
  return r;
}
