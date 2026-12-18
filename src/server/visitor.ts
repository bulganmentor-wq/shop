import "server-only";
import { FingerprintServerApiClient, Region, ServerApiError } from "@fingerprint/node-sdk";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rowsOf } from "@/db/rows";
import { env } from "@/lib/env";

/**
 * Server-side visitor identification (PDF §12): the browser sends only the
 * Fingerprint `event_id`; the visitor id is read from Fingerprint's Server API
 * here, never trusted from the client. Bots, replayed payloads, stale or
 * foreign events and re-used event ids are rejected.
 */

export type VisitorCheck = { ok: true; visitorId: string } | { ok: false; status: 400 | 403 | 503; error: string };

/** Event must be this fresh (the browser asks for a new one before each message). */
const MAX_EVENT_AGE_MS = 10 * 60_000;
const EVENT_ID = /^[A-Za-z0-9._-]{8,64}$/;

type EventLike = {
  timestamp: number;
  replayed?: boolean;
  bot?: "bad" | "good" | "not_detected";
  url?: string;
  identification?: { visitor_id: string };
};
type Lookup = (eventId: string) => Promise<EventLike>;

let lookupOverride: Lookup | null = null;
/** Tests inject a fake Server API. */
export function setVisitorLookupForTest(fn: Lookup | null) {
  lookupOverride = fn;
}

let client: FingerprintServerApiClient | null = null;
function lookup(eventId: string): Promise<EventLike> {
  if (lookupOverride) return lookupOverride(eventId);
  const e = env();
  if (!e.FINGERPRINT_SECRET_API_KEY) throw new Error("FINGERPRINT_SECRET_API_KEY тохируулаагүй");
  client ??= new FingerprintServerApiClient({
    apiKey: e.FINGERPRINT_SECRET_API_KEY,
    region: { us: Region.Global, eu: Region.EU, ap: Region.AP }[e.NEXT_PUBLIC_FINGERPRINT_REGION],
  });
  const opts = e.FINGERPRINT_RULESET_ID ? { ruleset_id: e.FINGERPRINT_RULESET_ID } : undefined;
  return client.getEvent(eventId, opts) as Promise<EventLike>;
}

/**
 * @param consume mark the event id as used (POST). A read-only call (remaining
 * credits) may look at the same event without consuming it.
 */
export async function verifyVisitor(eventId: unknown, { consume, now = Date.now() }: { consume: boolean; now?: number }): Promise<VisitorCheck> {
  if (typeof eventId !== "string" || !EVENT_ID.test(eventId)) return { ok: false, status: 400, error: "Хүсэлт буруу байна. Хуудсаа дахин ачаална уу." };

  let ev: EventLike;
  try {
    ev = await lookup(eventId);
  } catch (e) {
    const status = e instanceof ServerApiError ? e.statusCode : (e as { statusCode?: number } | null)?.statusCode;
    if (status === 404 || status === 400) {
      return { ok: false, status: 403, error: "Таныг танихад алдаа гарлаа. Хуудсаа дахин ачаална уу." };
    }
    console.error("[visitor] fingerprint lookup failed", e instanceof ServerApiError ? e.statusCode : e instanceof Error ? e.message : e);
    return { ok: false, status: 503, error: "Түр алдаа гарлаа. Хэсэг хугацааны дараа дахин оролдоно уу." };
  }

  const visitorId = ev.identification?.visitor_id;
  if (!visitorId) return { ok: false, status: 403, error: "Таныг танихад алдаа гарлаа. Хуудсаа дахин ачаална уу." };
  if (ev.replayed) return { ok: false, status: 403, error: "Хүсэлт давтагдсан байна. Хуудсаа дахин ачаална уу." };
  if (now - ev.timestamp > MAX_EVENT_AGE_MS || ev.timestamp - now > 60_000) {
    return { ok: false, status: 403, error: "Хугацаа дууссан. Хуудсаа дахин ачаална уу." };
  }
  // Bad bots (headless, automation) are blocked in production; dev logs them so local testing works.
  if (ev.bot === "bad") {
    if (process.env.NODE_ENV === "production") return { ok: false, status: 403, error: "Автомат хүсэлт хориотой." };
    console.warn("[visitor] bad bot allowed outside production");
  }
  if (process.env.NODE_ENV === "production" && ev.url) {
    try {
      if (new URL(ev.url).host !== new URL(env().NEXT_PUBLIC_APP_URL).host) {
        return { ok: false, status: 403, error: "Хүсэлт буруу эх сурвалжаас ирсэн." };
      }
    } catch {
      return { ok: false, status: 403, error: "Хүсэлт буруу эх сурвалжаас ирсэн." };
    }
  }
  // One message per identification event: a captured event id can't be reused.
  if (consume && !(await claimEvent(eventId, ev.timestamp))) {
    return { ok: false, status: 403, error: "Хүсэлт давтагдсан байна. Хуудсаа дахин ачаална уу." };
  }
  return { ok: true, visitorId };
}

/**
 * Records the event id once (keyed on its own timestamp, so no window boundary
 * can let it through twice). Old rows are pruned by the reconcile cron.
 */
async function claimEvent(eventId: string, timestampMs: number): Promise<boolean> {
  const res = await db.execute(sql`
    INSERT INTO rate_limits (key, window_start, count)
    VALUES (${`fp-event:${eventId}`}, to_timestamp(${timestampMs / 1000}), 1)
    ON CONFLICT (key, window_start) DO NOTHING
    RETURNING count`);
  return rowsOf(res).length === 1;
}
