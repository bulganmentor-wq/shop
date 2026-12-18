import { Plus, Search } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { adminMain, AdminHeader, PRODUCT_STATUS, Tone } from "@/components/admin/bits";
import { ReindexButton } from "@/components/admin/reindex-button";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime, formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { listAdminProducts } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Бараа" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const FILTERS = [
  { key: "", label: "Идэвхтэй + ноорог" },
  { key: "active", label: "Идэвхтэй" },
  { key: "draft", label: "Ноорог" },
  { key: "archived", label: "Архив" },
] as const;

export default async function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireAdmin("/admin/products");
  const sp = await searchParams;
  const status = FILTERS.some((f) => f.key === one(sp.status)) ? one(sp.status) : "";
  const q = one(sp.q).slice(0, 100);
  const list = await listAdminProducts({ q, status });
  const href = (s: string) => {
    const p = new URLSearchParams();
    if (s) p.set("status", s);
    if (q) p.set("q", q);
    const str = p.toString();
    return `/admin/products${str ? `?${str}` : ""}`;
  };

  return (
    <main className={adminMain}>
      <AdminHeader title="Бараа" subtitle={`${list.length} бараа`}>
        <ReindexButton />
        <Link href="/admin/products/new" className={buttonVariants()}>
          <Plus /> Шинэ бараа
        </Link>
      </AdminHeader>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Төлөв" className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={href(f.key)}
              aria-current={f.key === status ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm transition-colors",
                f.key === status ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        <form method="get" className="relative">
          {status && <input type="hidden" name="status" value={status} />}
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input name="q" defaultValue={q} placeholder="Нэр, slug, SKU" aria-label="Бараа хайх" className="w-64 pl-8" />
        </form>
      </div>

      <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Бараа</th>
              <th className="px-4 py-3 font-medium">Ангилал</th>
              <th className="px-4 py-3 font-medium">Төлөв</th>
              <th className="px-4 py-3 text-right font-medium">Хувилбар</th>
              <th className="px-4 py-3 text-right font-medium">Нөөц</th>
              <th className="px-4 py-3 text-right font-medium">Үнэ</th>
              <th className="px-4 py-3 text-right font-medium">Шинэчилсэн</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  Бараа олдсонгүй.
                </td>
              </tr>
            ) : (
              list.map((p) => (
                <tr key={p.id} className="relative hover:bg-muted/40">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                        {p.image && <Image src={p.image} alt="" fill sizes="40px" className="object-cover" />}
                      </div>
                      <div className="min-w-0">
                        <Link href={`/admin/products/${p.id}`} className="font-medium after:absolute after:inset-0">
                          {p.name}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">/{p.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">{p.category}</td>
                  <td className="px-4 py-2.5">
                    <Tone tone={PRODUCT_STATUS[p.status].tone}>{PRODUCT_STATUS[p.status].label}</Tone>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.variants}</td>
                  <td className={cn("px-4 py-2.5 text-right tabular-nums", p.stock === 0 && "text-destructive")}>{p.stock}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">
                    {p.minPrice == null ? "—" : p.minPrice === p.maxPrice ? formatMnt(p.minPrice) : `${formatMnt(p.minPrice)} – ${formatMnt(p.maxPrice ?? p.minPrice)}`}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs text-muted-foreground tabular-nums">{formatDateTime(p.updatedAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
