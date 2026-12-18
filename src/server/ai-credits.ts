import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/db/rows";
import { aiUsage } from "@/db/schema";
import { AI_DAILY_LIMIT } from "@/lib/constants";
import { ubDate } from "@/lib/format";

/**
 * Free AI messages per Fingerprint visitor per Ulaanbaatar day (PDF §12).
 * A credit is taken with ONE atomic upsert whose UPDATE only fires while the
 * count is below the limit, so concurrent requests can never exceed it.
 * A failed OpenAI call gives the credit back.
 */

export type Feature = "stylist";

export async function consumeCredit(visitorId: string, feature: Feature = "stylist", limit = AI_DAILY_LIMIT): Promise<{ ok: boolean; left: number }> {
  const day = ubDate();
  const res = await db.execute(sql`
    INSERT INTO ai_usage (visitor_id, feature, day, count)
    VALUES (${visitorId}, ${feature}, ${day}, 1)
    ON CONFLICT (visitor_id, feature, day) DO UPDATE SET count = ai_usage.count + 1
    WHERE ai_usage.count < ${limit}
    RETURNING count`);
  const row = rowsOf<{ count: number }>(res)[0];
  if (!row) return { ok: false, left: 0 };
  return { ok: true, left: Math.max(0, limit - Number(row.count)) };
}

export async function refundCredit(visitorId: string, feature: Feature = "stylist"): Promise<void> {
  await db
    .update(aiUsage)
    .set({ count: sql`${aiUsage.count} - 1` })
    .where(and(eq(aiUsage.visitorId, visitorId), eq(aiUsage.feature, feature), eq(aiUsage.day, ubDate()), gt(aiUsage.count, 0)));
}

export async function creditsLeft(visitorId: string, feature: Feature = "stylist", limit = AI_DAILY_LIMIT): Promise<number> {
  const [row] = await db
    .select({ count: aiUsage.count })
    .from(aiUsage)
    .where(and(eq(aiUsage.visitorId, visitorId), eq(aiUsage.feature, feature), eq(aiUsage.day, ubDate())))
    .limit(1);
  return Math.max(0, limit - (row?.count ?? 0));
}
