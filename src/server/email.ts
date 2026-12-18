import "server-only";
import { render } from "@react-email/components";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { after } from "next/server";
import type { ReactElement } from "react";
import { db } from "@/db";
import { emails, orderEvents, orderItems, orders, productVariants, products, refunds } from "@/db/schema";
import { orderNumber, STORE_NAME } from "@/lib/constants";
import { isUndeliverable } from "@/lib/email-address";
import { env } from "@/lib/env";
import {
  AdminAlertEmail,
  LatePaymentRefundEmail,
  OrderConfirmationEmail,
  OrderDeliveredEmail,
  OrderRefundedEmail,
  OrderShippedEmail,
  type EmailOrder,
} from "@/emails/templates";

/** Attempts per email before it stays `failed` for a human to look at. */
export const MAX_EMAIL_ATTEMPTS = 5;
/** A claimed row is invisible to other senders this long (crash = retry after it). */
const LEASE_MINUTES = 2;

export type SendResult = { ok: true; id: string } | { ok: false; error: string; permanent?: boolean };
export type Sender = (msg: { from: string; to: string; subject: string; html: string; text: string; idempotencyKey: string }) => Promise<SendResult>;

let senderOverride: Sender | null = null;
/** Tests inject a fake sender (no network). */
export function setSenderForTest(s: Sender | null) {
  senderOverride = s;
}

async function resendSender(apiKey: string): Promise<Sender> {
  const { Resend } = await import("resend");
  const client = new Resend(apiKey);
  return async ({ idempotencyKey, ...msg }) => {
    try {
      const { data, error } = await client.emails.send(msg, { idempotencyKey });
      if (data?.id) return { ok: true, id: data.id };
      // 4xx validation (bad address, unverified domain) will not fix itself by retrying.
      const code = error?.statusCode ?? null;
      return { ok: false, error: `${error?.name ?? "error"}${code ? ` ${code}` : ""}: ${error?.message ?? "unknown"}`.slice(0, 300), permanent: code === 403 || code === 422 };
    } catch (e) {
      return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
    }
  };
}

type Rendered = { subject: string; element: ReactElement };

async function loadOrder(orderId: number): Promise<EmailOrder | null> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o) return null;
  const items = await db
    .select({ name: orderItems.name, options: orderItems.options, qty: orderItems.qty, unitPriceMnt: orderItems.unitPriceMnt })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.id));
  return { ...o, items };
}

/** Builds the message for one outbox row; null = nothing sensible to send (row gets skipped). */
export async function renderEmail(row: { type: string; dedupeKey: string; orderId: number | null }, appUrl: string): Promise<Rendered | null> {
  if (row.type === "admin.payment_alert") {
    // dedupe key: admin:<kind>:<key>
    const [, kind = "alert", ...rest] = row.dedupeKey.split(":");
    let detail: string | undefined;
    if (kind === "low_stock") {
      const variantId = Number(rest[0]);
      const [v] = Number.isInteger(variantId)
        ? await db
            .select({ name: products.name, sku: productVariants.sku, stock: productVariants.stock })
            .from(productVariants)
            .innerJoin(products, eq(products.id, productVariants.productId))
            .where(eq(productVariants.id, variantId))
        : [];
      if (v) detail = `${v.name} (${v.sku}): ${v.stock} ширхэг үлдсэн.`;
    }
    return {
      subject: `[${STORE_NAME} админ] ${kind}${row.orderId ? ` · ${orderNumber(row.orderId)}` : ""}`,
      element: AdminAlertEmail({ appUrl, kind, orderId: row.orderId, detail }),
    };
  }

  if (!row.orderId) return null;
  const order = await loadOrder(row.orderId);
  if (!order) return null;
  const no = orderNumber(order.id);
  switch (row.type) {
    case "order.confirmation":
      return { subject: `${no} — төлбөр баталгаажлаа`, element: OrderConfirmationEmail({ appUrl, order }) };
    case "order.shipped":
      return { subject: `${no} — хүргэлтэнд гарлаа`, element: OrderShippedEmail({ appUrl, order }) };
    case "order.delivered":
      return { subject: `${no} — хүргэгдлээ`, element: OrderDeliveredEmail({ appUrl, order }) };
    case "order.refunded": {
      // dedupe key: order.refunded:<orderId>:<refundId>
      const refundId = Number(row.dedupeKey.split(":")[2]);
      const [r] = Number.isInteger(refundId) ? await db.select({ amountMnt: refunds.amountMnt }).from(refunds).where(eq(refunds.id, refundId)) : [];
      return { subject: `${no} — буцаалт бүртгэгдлээ`, element: OrderRefundedEmail({ appUrl, order, refundMnt: r?.amountMnt ?? null }) };
    }
    case "order.late_payment_refund":
      return { subject: `${no} — төлбөрийг тань буцаана`, element: LatePaymentRefundEmail({ appUrl, order }) };
    default:
      return null;
  }
}

export type DeliveryReport = { configured: boolean; sent: number; failed: number; skipped: number };

/**
 * Delivers due outbox rows. Each row is claimed with a short lease (one atomic
 * UPDATE … FOR UPDATE SKIP LOCKED), so concurrent runs never pick the same row;
 * Resend's idempotency key guards a crash between "sent" and our write.
 * A row becomes `sent` only after Resend returned an id. Without RESEND_API_KEY /
 * EMAIL_FROM nothing is claimed: rows wait, honestly `pending`.
 */
export async function deliverPendingEmails({ limit = 20 }: { limit?: number } = {}): Promise<DeliveryReport> {
  const e = env();
  const from = e.EMAIL_FROM;
  if (!senderOverride && (!e.RESEND_API_KEY || !from)) return { configured: false, sent: 0, failed: 0, skipped: 0 };
  const send = senderOverride ?? (await resendSender(e.RESEND_API_KEY!));
  const report: DeliveryReport = { configured: true, sent: 0, failed: 0, skipped: 0 };

  const claimed = await db
    .update(emails)
    .set({ attempts: sql`${emails.attempts} + 1`, nextAttemptAt: sql`now() + make_interval(mins => ${LEASE_MINUTES})` })
    .where(
      inArray(
        emails.id,
        sql`(SELECT id FROM emails
             WHERE status IN ('pending','failed') AND attempts < ${MAX_EMAIL_ATTEMPTS}
               AND (next_attempt_at IS NULL OR next_attempt_at <= now())
             ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED)`,
      ),
    )
    .returning();

  for (const row of claimed) {
    // Defence in depth: never mail placeholder addresses.
    if (isUndeliverable(row.to)) {
      await db.update(emails).set({ status: "skipped", error: "reserved test address" }).where(eq(emails.id, row.id));
      report.skipped++;
      continue;
    }
    let msg: Rendered | null;
    let html: string;
    let text: string;
    try {
      msg = await renderEmail(row, e.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""));
      if (!msg) {
        await db.update(emails).set({ status: "skipped", error: "nothing to render" }).where(eq(emails.id, row.id));
        report.skipped++;
        continue;
      }
      html = await render(msg.element);
      text = await render(msg.element, { plainText: true });
    } catch (err) {
      await fail(row.id, row.attempts, `render: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300), false);
      report.failed++;
      continue;
    }

    const res = await send({ from: from ?? `${STORE_NAME} <onboarding@resend.dev>`, to: row.to, subject: msg.subject, html, text, idempotencyKey: `email-${row.id}` });
    if (res.ok) {
      await db.update(emails).set({ status: "sent", providerId: res.id, sentAt: sql`now()`, error: null, nextAttemptAt: null }).where(eq(emails.id, row.id));
      if (row.orderId && row.type.startsWith("order.")) {
        // Logged only now, after the provider accepted it.
        await db.insert(orderEvents).values({ orderId: row.orderId, type: "email_sent", note: row.type, actor: "system" });
      }
      report.sent++;
    } else {
      await fail(row.id, row.attempts, res.error, res.permanent ?? false);
      console.warn(`[email] ${row.type} #${row.id} failed (attempt ${row.attempts})`);
      report.failed++;
    }
  }
  return report;
}

async function fail(id: number, attempts: number, error: string, permanent: boolean) {
  // Backoff 5, 20, 45, 80 min; permanent errors stop retrying.
  await db
    .update(emails)
    .set({
      status: "failed",
      error,
      attempts: permanent ? MAX_EMAIL_ATTEMPTS : attempts,
      nextAttemptAt: sql`now() + make_interval(mins => ${5 * attempts * attempts})`,
    })
    .where(eq(emails.id, id));
}

/**
 * Best-effort immediate delivery after the response (Next `after`). The cron
 * remains the durable path; outside a request scope this silently does nothing.
 */
export function kickEmailDelivery() {
  try {
    after(() =>
      deliverPendingEmails({ limit: 5 }).catch((err) => console.error("[email] kick failed", err instanceof Error ? err.message : err)),
    );
  } catch {
    // not in a request (scripts, tests): cron will deliver
  }
}
