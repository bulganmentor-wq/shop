import { AuthError, requireUserApi } from "@/lib/auth/guards";
import { parseOrderId } from "@/server/orders";
import { rateLimit } from "@/server/ops";
import { pollPayment } from "@/server/payments";

const noStore = { "Cache-Control": "no-store" };

/** Pay-page polling. Owner only; per-user rate limit; Verify.MN hit at most every 3 s per invoice. */
export async function GET(_req: Request, ctx: RouteContext<"/api/payments/[orderId]/status">) {
  try {
    const user = await requireUserApi();
    const orderId = parseOrderId((await ctx.params).orderId);
    if (!orderId) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
    if (!(await rateLimit(`poll:${user.id}`, 60, 60))) return Response.json({ error: "rate_limited" }, { status: 429, headers: noStore });
    const view = await pollPayment(orderId, user.id);
    if (!view) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
    return Response.json(view, { headers: noStore });
  } catch (e) {
    if (e instanceof AuthError) return Response.json({ error: "unauthorized" }, { status: e.status, headers: noStore });
    console.error("[payments] status failed", e instanceof Error ? e.message : e);
    return Response.json({ error: "server_error" }, { status: 500, headers: noStore });
  }
}
