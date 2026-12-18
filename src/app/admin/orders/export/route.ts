import { connection } from "next/server";
import { AuthError, requireAdminApi } from "@/lib/auth/guards";
import { financeCsv, financeRows } from "@/server/finance";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** GET /admin/orders/export?from=YYYY-MM-DD&to=YYYY-MM-DD — finance CSV (admin only). */
export async function GET(request: Request) {
  await connection();
  try {
    await requireAdminApi();
  } catch (e) {
    if (e instanceof AuthError) return new Response(e.message, { status: e.status });
    throw e;
  }
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!DATE.test(from) || !DATE.test(to) || from > to) return new Response("from, to огноо буруу (YYYY-MM-DD)", { status: 400 });
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 366) return new Response("Хамгийн ихдээ 1 жилийн муж", { status: 400 });
  const csv = financeCsv(await financeRows(from, to));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maison-orders-${from}_${to}.csv"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
