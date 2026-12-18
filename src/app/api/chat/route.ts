import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth/guards";
import { consumeCredit, creditsLeft, refundCredit } from "@/server/ai-credits";
import { getActiveCatalog } from "@/server/catalog";
import { rateLimit } from "@/server/ops";
import { ChatRequest, recentOrders, runStylist, type ChatEvent } from "@/server/stylist";
import { verifyVisitor } from "@/server/visitor";

/**
 * AI stylist (PDF §12).
 *   GET  → remaining free messages for this visitor (header x-fp-event-id).
 *   POST → NDJSON stream: {type:'text',delta} | {type:'products',slugs,items} | {type:'order',order} | {type:'error'} | {type:'done'}.
 * Credits left are in the x-credits-left header. Nothing is stored.
 */

const MAX_BODY_BYTES = 64 * 1024;
const noStore = { "Cache-Control": "no-store" };
const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...noStore, ...headers } });

const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

export async function GET(request: Request) {
  await connection();
  const v = await verifyVisitor(request.headers.get("x-fp-event-id"), { consume: false });
  if (!v.ok) return json({ error: v.error }, v.status);
  const left = await creditsLeft(v.visitorId);
  return json({ left }, 200, { "x-credits-left": String(left) });
}

export async function POST(request: Request) {
  await connection();
  if (!(await rateLimit(`chat-ip:${clientIp(request)}`, 30, 600))) return json({ error: "Хэт олон хүсэлт. Түр хүлээнэ үү." }, 429);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "Мессеж хэт урт байна." }, 413);

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "Мессеж хэт урт байна." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Хүсэлт буруу байна." }, 400);
  }
  const parsed = ChatRequest.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Хүсэлт буруу байна." }, 400);

  const v = await verifyVisitor(parsed.data.eventId, { consume: true });
  if (!v.ok) return json({ error: v.error }, v.status);

  const credit = await consumeCredit(v.visitorId);
  if (!credit.ok) {
    return json({ error: "Өнөөдрийн үнэгүй мессежийн эрх дууссан. Маргааш дахин ирээрэй." }, 429, { "x-credits-left": "0" });
  }

  const [catalog, user] = await Promise.all([getActiveCatalog(), getSessionUser()]);
  const userOrders = user ? await recentOrders(user.id) : null;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (e: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runStylist({ messages: parsed.data.messages, catalog, userOrders, write, signal: request.signal });
        write({ type: "done" });
      } catch (e) {
        // Any OpenAI failure gives the credit back (PDF §12).
        await refundCredit(v.visitorId).catch(() => {});
        if (!request.signal.aborted) {
          console.error("[chat] stylist failed", e instanceof Error ? e.message.slice(0, 200) : e);
          write({ type: "error", message: "Stylist одоогоор хариулж чадсангүй. Таны эрх хасагдаагүй, дахин оролдоно уу." });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // client went away
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...noStore,
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "x-credits-left": String(credit.left),
      "X-Accel-Buffering": "no",
    },
  });
}
