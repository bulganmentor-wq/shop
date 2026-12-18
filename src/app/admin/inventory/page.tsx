import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { adminMain, AdminHeader, PRODUCT_STATUS, Tone } from "@/components/admin/bits";
import { StockCell } from "@/components/admin/stock-cell";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/guards";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listInventory } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Нөөц" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  await requireAdmin("/admin/inventory");
  const sp = await searchParams;
  const lowOnly = one(sp.low) === "1";
  const q = one(sp.q).slice(0, 100);
  const rows = await listInventory({ q, lowOnly });
  const tabHref = (low: boolean) => {
    const p = new URLSearchParams();
    if (low) p.set("low", "1");
    if (q) p.set("q", q);
    const s = p.toString();
    return `/admin/inventory${s ? `?${s}` : ""}`;
  };

  return (
    <main className={adminMain}>
      <AdminHeader title="Нөөц" subtitle="Тоог өөрчлөөд Enter дарна. Захиалга явагдаж байхад өөр хүн өөрчилсөн бол анхааруулна." />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Шүүлтүүр" className="flex gap-1">
          {[
            { low: false, label: "Бүгд" },
            { low: true, label: "Нөөц багатай" },
          ].map((t) => (
            <Link
              key={t.label}
              href={tabHref(t.low)}
              aria-current={t.low === lowOnly ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm transition-colors",
                t.low === lowOnly ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form method="get" className="relative">
          {lowOnly && <input type="hidden" name="low" value="1" />}
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Бараа, SKU" aria-label="Нөөц хайх" className="w-64 pl-8" />
        </form>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Бараа</th>
              <th className="px-4 py-3 font-medium">SKU</th>
              <th className="px-4 py-3 font-medium">Хувилбар</th>
              <th className="px-4 py-3 text-right font-medium">Үнэ</th>
              <th className="px-4 py-3 text-right font-medium" title="Төлбөр хүлээгдэж буй захиалгад түгжигдсэн">
                Түгжигдсэн
              </th>
              <th className="px-4 py-3 text-right font-medium">Босго</th>
              <th className="px-4 py-3 text-right font-medium">Нөөц</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  {lowOnly ? "Нөөц багатай хувилбар алга." : "Хувилбар олдсонгүй."}
                </td>
              </tr>
            ) : (
              rows.map((v) => {
                const variant = [v.color, v.size].filter(Boolean).join(" / ");
                return (
                  <tr key={v.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2">
                      <Link href={`/admin/products/${v.productId}`} className="hover:underline">
                        {v.productName}
                      </Link>
                      {v.productStatus !== "active" && (
                        <span className="ml-2">
                          <Tone tone={PRODUCT_STATUS[v.productStatus].tone}>{PRODUCT_STATUS[v.productStatus].label}</Tone>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">{v.sku}</td>
                    <td className="px-4 py-2 text-muted-foreground">{variant || "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMnt(v.priceMnt)}</td>
                    <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">{v.held || "—"}</td>
                    <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">{v.threshold}</td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex justify-end">
                        <StockCell key={`${v.id}:${v.stock}`} variantId={v.id} stock={v.stock} threshold={v.threshold} label={`${v.productName}${variant ? ` · ${variant}` : ""}`} />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
