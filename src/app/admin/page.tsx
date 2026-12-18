import { AlertTriangle, ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { adminMain, AdminHeader, Panel, StatusBadge } from "@/components/admin/bits";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { requireAdmin } from "@/lib/auth/guards";
import { orderNumber } from "@/lib/constants";
import { formatDateTime, formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getDashboard, type Kpi } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Хянах самбар" };

export default async function AdminDashboard() {
  const admin = await requireAdmin("/admin");
  const d = await getDashboard();

  return (
    <main className={adminMain}>
      <AdminHeader title="Хянах самбар" subtitle={`Сайн байна уу, ${admin.name}. Сүүлийн 30 хоногийг өмнөх 30 хоногтой харьцуулав.`} />

      {d.problems.length > 0 && (
        <Panel
          className="mb-6 bg-rose-50 ring-rose-200"
          title={
            <span className="flex items-center gap-2 text-rose-900">
              <AlertTriangle className="size-4" /> Анхаарах төлбөр, eBarimt ({d.problems.length})
            </span>
          }
        >
          <ul className="divide-y divide-rose-200 text-sm">
            {d.problems.map((p, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
                <span className="font-medium text-rose-950">{p.label}</span>
                {p.orderId && (
                  <Link href={`/admin/orders/${p.orderId}`} className="underline underline-offset-2">
                    {orderNumber(p.orderId)}
                  </Link>
                )}
                {p.detail && <span className="text-xs text-rose-900/70">{p.detail}</span>}
                <span className="ml-auto text-xs text-rose-900/70 tabular-nums">{formatDateTime(p.at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Орлого" kpi={d.revenue} format={formatMnt} />
        <KpiCard label="Захиалга" kpi={d.orders} format={String} />
        <KpiCard label="Дундаж захиалга" kpi={d.aov} format={formatMnt} />
        <Link href="/admin/inventory?low=1" className="rounded-2xl bg-card p-5 ring-1 ring-border transition hover:ring-foreground/20">
          <p className="text-sm text-muted-foreground">Нөөц багатай</p>
          <p className={cn("mt-2 text-3xl tabular-nums", d.lowStock > 0 && "text-destructive")}>{d.lowStock}</p>
          <p className="mt-1 text-xs text-muted-foreground">хувилбар босгоос доош</p>
        </Link>
      </div>

      <Panel className="mt-6">
        <RevenueChart series={d.series} />
      </Panel>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Panel title="Сүүлийн захиалгууд" action={<Link href="/admin/orders" className="text-xs underline underline-offset-2">Бүгд</Link>} className="xl:col-span-2">
          {d.recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">Захиалга алга.</p>
          ) : (
            <ul className="divide-y text-sm">
              {d.recent.map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/orders/${o.id}`} className="flex items-center gap-4 py-2.5 hover:bg-muted/50">
                    <span className="w-24 font-medium">{orderNumber(o.id)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.name || o.email}</span>
                    <StatusBadge status={o.status} />
                    <span className="w-28 text-right tabular-nums">{formatMnt(o.totalMnt)}</span>
                    <span className="hidden w-32 text-right text-xs text-muted-foreground tabular-nums sm:block">{formatDateTime(o.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Шилдэг 5 бараа · 30 хоног">
          {d.top.length === 0 ? (
            <p className="text-sm text-muted-foreground">Борлуулалт алга.</p>
          ) : (
            <ol className="space-y-3 text-sm">
              {d.top.map((p, i) => (
                <li key={p.productId ?? p.name} className="flex items-baseline gap-3">
                  <span className="w-4 text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    {p.productId ? (
                      <Link href={`/admin/products/${p.productId}`} className="hover:underline">
                        {p.name}
                      </Link>
                    ) : (
                      p.name
                    )}
                    <span className="block text-xs text-muted-foreground">{p.qty} ширхэг</span>
                  </span>
                  <span className="tabular-nums">{formatMnt(p.revenue)}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      <Panel title="Нөөц багатай" action={<Link href="/admin/inventory?low=1" className="text-xs underline underline-offset-2">Нөөц засах</Link>} className="mt-6">
        {d.lowStockItems.length === 0 ? (
          <p className="text-sm text-muted-foreground">Бүх хувилбарт хангалттай нөөц бий.</p>
        ) : (
          <ul className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {d.lowStockItems.map((v) => (
              <li key={v.variantId} className="flex items-baseline gap-3">
                <Link href={`/admin/products/${v.productId}`} className="min-w-0 flex-1 truncate hover:underline">
                  {v.name}
                  <span className="text-muted-foreground"> · {[v.color, v.size].filter(Boolean).join(" / ") || v.sku}</span>
                </Link>
                <span className={cn("tabular-nums", v.stock === 0 ? "text-destructive" : "text-amber-700")}>
                  {v.stock} / {v.threshold}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </main>
  );
}

function KpiCard({ label, kpi, format }: { label: string; kpi: Kpi; format: (n: number) => string }) {
  const change = kpi.prev > 0 ? ((kpi.value - kpi.prev) / kpi.prev) * 100 : null;
  const up = change !== null && change >= 0;
  return (
    <div className="rounded-2xl bg-card p-5 ring-1 ring-border">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl tabular-nums">{format(kpi.value)}</p>
      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        {change === null ? (
          "Өмнөх 30 хоногт өгөгдөл алга"
        ) : (
          <>
            <span className={cn("inline-flex items-center", up ? "text-emerald-700" : "text-destructive")}>
              {up ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
              {Math.abs(change).toFixed(1)}%
            </span>
            өмнөх 30 хоногоос
          </>
        )}
      </p>
    </div>
  );
}
