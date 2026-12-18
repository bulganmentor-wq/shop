"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/guards";
import { auth } from "@/lib/auth/server";
import { ReviewInput } from "@/lib/review";
import { deleteAccount } from "./account";
import { CART_COOKIE } from "./cart";
import { CATALOG_TAG, REVIEWS_TAG } from "./catalog";
import { rateLimit } from "./ops";
import { upsertReview } from "./reviews";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const Name = z.string().trim().min(1, "Нэрээ оруулна уу").max(80, "80 тэмдэгтээс ихгүй");

/** Profile: the name can change, the e-mail cannot (PDF §7). */
export async function updateNameAction(name: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Нэвтэрнэ үү" };
  const parsed = Name.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  if (!(await rateLimit(`profile:${user.id}`, 10, 600))) return { ok: false, error: "Хэт олон оролдлого. Түр хүлээнэ үү." };
  try {
    const { error } = await auth.updateUser({ name: parsed.data });
    if (error) {
      console.error("[account] updateUser failed", error.status ?? "", error.code ?? "");
      return { ok: false, error: "Нэрийг хадгалж чадсангүй. Дахин оролдоно уу." };
    }
  } catch (e) {
    console.error("[account] updateUser threw", e instanceof Error ? e.message : e);
    return { ok: false, error: "Нэрийг хадгалж чадсангүй. Дахин оролдоно уу." };
  }
  return { ok: true, message: "Нэр хадгалагдлаа" };
}

/** Write or update a review (delivered orders only; checked again on the server). */
export async function submitReviewAction(input: unknown): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Нэвтэрнэ үү" };
  const parsed = ReviewInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  if (!(await rateLimit(`review:${user.id}`, 20, 3600))) return { ok: false, error: "Хэт олон оролдлого. Дараа дахин оролдоно уу." };
  try {
    const r = await upsertReview(user, parsed.data);
    if (!r.ok) return r;
    updateTag(`reviews:${parsed.data.productId}`);
    updateTag(REVIEWS_TAG);
    updateTag(CATALOG_TAG); // rating_avg / rating_count on cards and listing
    return { ok: true, message: r.created ? "Сэтгэгдэл нийтлэгдлээ. Баярлалаа!" : "Сэтгэгдэл шинэчлэгдлээ" };
  } catch (e) {
    console.error("[review] failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "Хадгалж чадсангүй. Дахин оролдоно уу." };
  }
}

/**
 * Deletes the account after the user types their e-mail to confirm. Signs out
 * first, then removes the neon_auth.user row (cart, wishlist, reviews cascade;
 * orders keep user_id = NULL), then redirects home.
 */
export async function deleteAccountAction(confirmEmail: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Нэвтэрнэ үү" };
  if (typeof confirmEmail !== "string" || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
    return { ok: false, error: "Имэйл хаяг таарахгүй байна" };
  }
  if (!(await rateLimit(`delete-account:${user.id}`, 3, 3600))) return { ok: false, error: "Хэт олон оролдлого. Дараа дахин оролдоно уу." };

  try {
    await auth.signOut();
  } catch (e) {
    // Sessions are removed with the user row anyway (ON DELETE CASCADE).
    console.error("[account] signOut before delete failed", e instanceof Error ? e.message : e);
  }
  try {
    await deleteAccount(user.id);
  } catch (e) {
    console.error("[account] delete failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "Бүртгэлийг устгаж чадсангүй. Дахин нэвтэрч оролдоно уу." };
  }
  (await cookies()).delete(CART_COOKIE);
  updateTag(REVIEWS_TAG);
  updateTag(CATALOG_TAG);
  redirect("/?account=deleted");
}
