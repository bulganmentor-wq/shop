import { connection } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { reconcileReceipts } from "@/server/ebarimt";
import { deliverPendingEmails } from "@/server/email";
import { pruneRateLimits } from "@/server/ops";
import { reconcile } from "@/server/payments";

/** Vercel Cron (every 5 min, vercel.json). Authorization: Bearer CRON_SECRET. */
export async function GET(request: Request) {
  await connection(); // request-time only, never prerendered
  const secret = env().CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  const ok = Boolean(secret) && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("unauthorized", { status: 401 });
  const payments = await reconcile();
  // Receipts after payments, so orders confirmed in this run are seen; isolated so a
  // receipt failure never blocks payment reconciliation.
  const receipts = await reconcileReceipts().catch((e) => {
    console.error("[reconcile] receipts failed", e instanceof Error ? e.message : e);
    return null;
  });
  // Outbox last, so emails queued by this run go out in the same run.
  const emails = await deliverPendingEmails({ limit: 50 }).catch((e) => {
    console.error("[reconcile] emails failed", e instanceof Error ? e.message : e);
    return null;
  });
  const pruned = await pruneRateLimits().catch(() => null);
  return Response.json({ payments, receipts, emails, pruned }, { headers: { "Cache-Control": "no-store" } });
}
