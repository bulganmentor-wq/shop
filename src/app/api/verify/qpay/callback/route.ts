import { connection } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentEvents, payments } from "@/db/schema";
import { env } from "@/lib/env";
import { verifySignature } from "@/lib/verifymn";
import { markPaid } from "@/server/payments";

/**
 * QPay paid signal from Verify.MN (GET). Signature over the raw path+query; the
 * order is found by OUR `order` param and re-checked with the invoiceId stored on
 * it (never the one in the query). Must answer within 3 s; a 5xx makes Verify.MN
 * retry (1, 5, 30 min, 2 h). Logs never contain the secret or the signature.
 */
export async function GET(request: Request) {
  await connection(); // request-time only, never prerendered
  const url = new URL(request.url);
  const pathAndQuery = `${url.pathname}${url.search}`;
  const e = env();
  if (!verifySignature(request.headers.get("x-verify-signature"), pathAndQuery, [e.VERIFY_MN_CALLBACK_SECRET, e.VERIFY_MN_CALLBACK_SECRET_PREVIOUS])) {
    console.warn("[qpay-callback] rejected: bad or stale signature");
    return new Response("unauthorized", { status: 401 });
  }
  const orderId = Number(url.searchParams.get("order"));
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return new Response("ok", { status: 200 });

  const [p] = await db
    .select({ id: payments.id, invoiceId: payments.invoiceId })
    .from(payments)
    .where(and(eq(payments.orderId, orderId), eq(payments.invoiceId, url.searchParams.get("invoiceId") ?? "")))
    .limit(1);
  if (!p) {
    // Unknown invoice for this order: acknowledge, record, never mark anything.
    await db.insert(paymentEvents).values({ orderId, invoiceId: url.searchParams.get("invoiceId")?.slice(0, 80), source: "callback", type: "unknown_invoice" });
    return new Response("ok", { status: 200 });
  }

  try {
    const result = await Promise.race([
      markPaid(orderId, "callback"),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 2_500)),
    ]);
    return Response.json({ received: true, state: result.state });
  } catch (err) {
    console.error("[qpay-callback] processing failed", { orderId, error: err instanceof Error ? err.message : "unknown" });
    return new Response("retry", { status: 503 });
  }
}
