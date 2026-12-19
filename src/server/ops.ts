import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { isUndeliverable } from "@/lib/email-address";
import { env } from "@/lib/env";
import { kickEmailDelivery } from "./email";

/**
 * Fixed-window rate limit in Postgres (one atomic upsert).
 * Returns true while the caller is within `limit` hits per `windowSec`.
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  const res = await db.execute(sql`
    INSERT INTO rate_limits (key, window_start, count)
    VALUES (${key}, to_timestamp(floor(extract(epoch from now()) / ${windowSec}) * ${windowSec}), 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
    RETURNING count`);
  const rows = (Array.isArray(res) ? res : (res as unknown as { rows: unknown[] }).rows) as { count: number }[];
  return Number(rows[0]?.count ?? 0) <= limit;
}

/** Housekeeping (cron): drops rate-limit windows older than two days. */
export async function pruneRateLimits(): Promise<number> {
  const res = await db.execute(sql`DELETE FROM rate_limits WHERE window_start < now() - interval '2 days' RETURNING 1`);
  return (Array.isArray(res) ? res : ((res as unknown as { rows?: unknown[] }).rows ?? [])).length;
}

export type EmailType =
  | "order.confirmation"
  | "order.shipped"
  | "order.delivered"
  | "order.refunded"
  | "order.late_payment_refund"
  | "admin.payment_alert";

/**
 * Outbox: records an email to send exactly once (dedupe key). Delivery
 * (server/email.ts) runs right after the response when possible and from the
 * cron otherwise; a row is "sent" only after Resend accepted it.
 * Seed / test recipients (@example.com, *.test …) are never queued.
 */
export async function queueEmail(type: EmailType, dedupeKey: string, to: string | undefined, orderId?: number): Promise<boolean> {
  if (!to || isUndeliverable(to)) return false;
  const r = await db.insert(emails).values({ type, dedupeKey, to, orderId }).onConflictDoNothing({ target: emails.dedupeKey }).returning({ id: emails.id });
  if (r.length > 0) kickEmailDelivery();
  return r.length > 0;
}

/** Admin alert (balance, settings, amount mismatch, late payment without stock). */
export async function alertAdmin(kind: string, dedupeKey: string, orderId?: number) {
  console.warn(`[alert] ${kind}`, orderId ? `order=${orderId}` : "");
  await queueEmail("admin.payment_alert", `admin:${kind}:${dedupeKey}`, env().ADMIN_ALERT_EMAIL, orderId);
}
