"use server";

import { getSessionUser } from "@/lib/auth/guards";
import { getOrderForUser } from "./orders";
import { issueForOrder, reissueForCustomer, type IssueResult } from "./ebarimt";
import { rateLimit } from "./ops";

/**
 * Shopper-facing eBarimt: issued inside the shopper's own request so the
 * lottery number and QR are handed straight to their browser (never stored).
 */
export async function getReceiptAction(orderId: number): Promise<IssueResult> {
  const user = await getSessionUser();
  if (!user || !Number.isSafeInteger(orderId)) return { state: "not_eligible" };
  if (!(await getOrderForUser(orderId, user.id))) return { state: "not_eligible" };
  if (!(await rateLimit(`ebarimt:${user.id}`, 10, 600))) return { state: "error", message: "Хэт олон оролдлого. Хэдэн минутын дараа дахин оролдоно уу." };
  return issueForOrder(orderId, true);
}

/** "Show again": the lottery can't be re-fetched, so the receipt is reissued (capped per order). */
export async function reissueReceiptAction(orderId: number): Promise<IssueResult> {
  const user = await getSessionUser();
  if (!user || !Number.isSafeInteger(orderId)) return { state: "not_eligible" };
  if (!(await getOrderForUser(orderId, user.id))) return { state: "not_eligible" };
  if (!(await rateLimit(`ebarimt-reissue:${orderId}`, 2, 86_400))) {
    return { state: "error", message: "Баримтыг өнөөдөр дахин гаргах хязгаарт хүрсэн. eBarimt аппаас ДДТД-ээр харна уу." };
  }
  return reissueForCustomer(orderId);
}
