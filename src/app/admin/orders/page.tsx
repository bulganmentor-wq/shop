import { Download, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { adminMain, AdminHeader, Panel, StatusBadge } from "@/components/admin/bits";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/guards";
import { orderNumber } from "@/lib/constants";
import { formatDateTime, formatMnt, ubDate } from "@/lib/format";
import { ORDER_TABS, type OrderTab } from "@/lib/order-state";
import { cn } from "@/lib/utils";
import { ADMIN_PAGE_SIZE, listOrders } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Захиалга" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireAdmin("/admin/orders");
  const sp = await searchParams;
  const tab: OrderTab = one(sp.tab) in ORDER_TABS ? (one(sp.tab) as OrderTab) : "all";
  const q = one(sp.q).slice(0, 100);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(one(sp.page), 10) || 1));
  const { list, total } = await listOrders({ tab, q, page });
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));

  const href = (patch: { tab?: OrderTab; page?: number }) => {
    const p = new URLSearchParams();
    const t = patch.tab ?? tab;
    if (t !== "all") p.set("tab", t);
    if (q) p.set("q", q);
    const pg = patch.page ?? 1;
    if (pg > 1) p.set("page", String(pg));
    const s = p.toString();
    return `/admin/orders${s ? `?${s}` : ""}`;
  };

  return (
    <main className={adminMain}>
      <AdminHeader title="Захиалга" subtitle={`Нийт ${total} захиалга`} />

      <Panel className="mb-6" title="Санхүүгийн тайлан (CSV)">
        <form action="/admin/orders/export" method="get" className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">
            <span className="text-xs text-muted-foreground">Эхлэх огноо</span>
            <Input type="date" name="from" defaultValue={ubDate(30)} required className="w-40" />
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-muted-foreground">Дуусах огноо</span>
            <Input type="date" name="to" defaultValue={ubDate()} required className="w-40" />
          </label>
          <button type="submit" className={buttonVariants({ variant: "outline" })}>
            <Download /> Татах
          </button>
          <p className="basis-full text-xs text-muted-foreground">
            Тухайн хугацаанд төлөгдсөн захиалга: QPay нэхэмжлэх, 2% шимтгэл, буцаалт, eBarimt ДДТД. Excel-д шууд нээгдэнэ.
          </p>
        </form>
      </Panel>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Төлөв" className="flex flex-wrap gap-1">
          {(Object.keys(ORDER_TABS) as OrderTab[]).map((t) => (
            <Link
              key={t}
              href={href({ tab: t })}
              aria-current={t === tab ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm transition-colors",
                t === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {ORDER_TABS[t].label}
            </Link>
          ))}
        </nav>
        <form method="get" className="relative">
          {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="ORD-1001, имэйл, утас, нэр" aria-label="Захиалга хайх" className="w-72 pl-8" />
        </form>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Дугаар</th>
              <th className="px-4 py-3 font-medium">Огноо</th>
              <th className="px-4 py-3 font-medium">Захиалагч</th>
              <th className="px-4 py-3 font-medium">Төлөв</th>
              <th className="px-4 py-3 text-right font-medium">Бараа</th>
              <th className="px-4 py-3 text-right font-medium">Дүн</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                  Захиалга олдсонгүй.
                </td>
              </tr>
            ) : (
              list.map((o) => (
                <tr key={o.id} className="relative hover:bg-muted/40">
                  <td className="px-4 py-3 font-medium">
                    <Link href={`/admin/orders/${o.id}`} className="after:absolute after:inset-0">
                      {orderNumber(o.id)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground tabular-nums">{formatDateTime(o.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className="block">{o.address?.name || "—"}</span>
                    <span className="block text-xs text-muted-foreground">
                      {o.email} · {o.phone}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={o.status} />
                    {o.deliveryMethod === "express" && <span className="ml-2 text-xs text-muted-foreground">шуурхай</span>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{o.items}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatMnt(o.totalMnt)}
                    {o.refundedMnt > 0 && <span className="block text-xs text-rose-700">−{formatMnt(o.refundedMnt)}</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav aria-label="Хуудас" className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {page} / {pages} хуудас
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={href({ page: page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Өмнөх
              </Link>
            )}
            {page < pages && (
              <Link href={href({ page: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Дараах
              </Link>
            )}
          </div>
        </nav>
      )}
    </main>
  );
}
