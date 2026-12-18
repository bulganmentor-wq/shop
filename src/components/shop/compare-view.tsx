"use client";

import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { ProductSpec } from "@/db/schema";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CatalogItem } from "@/server/catalog";
import { setCompare, useStore } from "./store";
import { Stars } from "./stars";

export function CompareView({ catalog, specs }: { catalog: CatalogItem[]; specs: Record<number, ProductSpec[]> }) {
  const ids = useStore((s) => s.compare);
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const items = ids.map((id) => byId.get(id)).filter((p): p is CatalogItem => p != null);

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed px-6 py-20 text-center">
        <p className="font-serif text-2xl">Харьцуулах бараа сонгоогүй байна</p>
        <p className="mt-2 text-sm text-muted-foreground">Барааны карт дээрх харьцуулах товчоор 4 хүртэл бараа нэмнэ.</p>
        <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "mt-6 rounded-full")}>
          Дэлгүүр үзэх
        </Link>
      </div>
    );
  }

  const specLabels = [...new Set(items.flatMap((p) => (specs[p.id] ?? []).map(([k]) => k)))];
  const cheapest = items.reduce((a, b) => (b.priceMnt < a.priceMnt ? b : a));
  const topRated = items.reduce((a, b) => (b.ratingAvg > a.ratingAvg ? b : a));

  const rows: { label: string; render: (p: CatalogItem) => React.ReactNode }[] = [
    { label: "Үнэ", render: (p) => <span className="tabular-nums">{formatMnt(p.priceMnt)}</span> },
    { label: "Ангилал", render: (p) => p.categoryName },
    {
      label: "Үнэлгээ",
      render: (p) =>
        p.ratingCount > 0 ? (
          <span className="flex items-center gap-1.5">
            <Stars value={p.ratingAvg} size="size-3" /> {p.ratingAvg.toFixed(1)}
          </span>
        ) : (
          "—"
        ),
    },
    { label: "Өнгө", render: (p) => p.colors.map((c) => c.name).join(", ") || "—" },
    { label: "Хэмжээ", render: (p) => p.sizes.join(", ") || "—" },
    { label: "Нөөц", render: (p) => (p.inStock ? "Байгаа" : "Дууссан") },
    ...specLabels.map((label) => ({ label, render: (p: CatalogItem) => specs[p.id]?.find(([k]) => k === label)?.[1] ?? "—" })),
  ];

  return (
    <div className="space-y-10">
      {items.length > 1 && (
        <div className="rounded-2xl bg-muted p-5 text-sm">
          <p className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
            <span>Товч дүгнэлт</span>
            <span className="rounded-full bg-background px-2 py-0.5">жишээ контент</span>
          </p>
          <p>
            Хамгийн хямд нь <strong>{cheapest.name}</strong> ({formatMnt(cheapest.priceMnt)}).{" "}
            {topRated.ratingCount > 0 && (
              <>
                Хамгийн өндөр үнэлгээтэй нь <strong>{topRated.name}</strong> ({topRated.ratingAvg.toFixed(1)}).
              </>
            )}
          </p>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
          <caption className="sr-only">Барааны харьцуулалт</caption>
          <thead>
            <tr>
              <th scope="col" className="w-32" />
              {items.map((p) => (
                <th key={p.id} scope="col" className="p-3 text-left align-top font-normal">
                  <div className="relative">
                    <Link href={`/products/${p.slug}`} className="block">
                      <div className="relative aspect-4/5 overflow-hidden rounded-xl bg-muted">
                        {p.image && <Image src={p.image} alt={p.name} fill sizes="200px" className="object-cover" />}
                      </div>
                      <p className="mt-2 line-clamp-2 font-medium">{p.name}</p>
                    </Link>
                    <button
                      type="button"
                      aria-label={`${p.name}-г хасах`}
                      onClick={() => setCompare(ids.filter((id) => id !== p.id))}
                      className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-background/90"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t">
                <th scope="row" className="p-3 text-left align-top font-normal text-muted-foreground">
                  {r.label}
                </th>
                {items.map((p) => (
                  <td key={p.id} className="p-3 align-top">
                    {r.render(p)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
