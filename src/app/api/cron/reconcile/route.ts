import { connection } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { reconcile } from "@/server/payments";

/** Vercel Cron (every 5 min, vercel.json). Authorization: Bearer CRON_SECRET. */
export async function GET(request: Request) {
  await connection(); // request-time only, never prerendered
  const secret = env().CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  const ok = Boolean(secret) && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("unauthorized", { status: 401 });
  const report = await reconcile();
  return Response.json(report, { headers: { "Cache-Control": "no-store" } });
}
