"use client";

import { SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  parseListingParams,
  RATING_OPTIONS,
  SORT_KEYS,
  SORT_LABELS,
  toQuery,
  type ListingParams,
  type SortKey,
} from "@/lib/catalog-params";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Facets = {
  categories: { slug: string; name: string }[];
  colors: { name: string; hex: string }[];
  sizes: string[];
  minPrice: number;
  maxPrice: number;
};

function useListing(fixedCategory?: string) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, startTransition] = useTransition();
  const raw: Record<string, string | string[]> = {};
  for (const key of new Set(sp.keys())) {
    const vals = sp.getAll(key);
    raw[key] = vals.length > 1 ? vals : vals[0];
  }
  const params = parseListingParams(raw);
  const update = (patch: Partial<ListingParams>) => {
    const next = { ...params, page: 1, ...patch };
    startTransition(() => router.replace(`${pathname}${toQuery(next, Boolean(fixedCategory))}`, { scroll: false }));
  };
  return { params, update, pending };
}

export function SortSelect({ fixedCategory }: { fixedCategory?: string }) {
  const { params, update } = useListing(fixedCategory);
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Эрэмбэ:</span>
      <select
        value={params.sort}
        onChange={(e) => update({ sort: e.target.value as SortKey })}
        className="h-9 rounded-full border border-input bg-card px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        {SORT_KEYS.map((k) => (
          <option key={k} value={k}>
            {SORT_LABELS[k]}
          </option>
        ))}
      </select>
    </label>
  );
}

function toggle<T>(list: T[], v: T) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function FilterPanel({ facets, fixedCategory }: { facets: Facets; fixedCategory?: string }) {
  const { params, update, pending } = useListing(fixedCategory);

  function applyPrice(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => {
      const v = Number(String(f.get(k) ?? "").replace(/[^\d]/g, ""));
      return v > 0 ? v : undefined;
    };
    update({ minPrice: n("min"), maxPrice: n("max") });
  }

  return (
    <div className={cn("space-y-8 text-sm transition-opacity", pending && "opacity-60")}>
      {!fixedCategory && (
        <FilterGroup title="Ангилал">
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => update({ category: undefined })}
              className={cn("rounded-lg px-2 py-1.5 text-left hover:bg-muted", !params.category && "font-medium")}
            >
              Бүгд
            </button>
            {facets.categories.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => update({ category: c.slug })}
                aria-pressed={params.category === c.slug}
                className={cn("rounded-lg px-2 py-1.5 text-left hover:bg-muted", params.category === c.slug && "bg-muted font-medium")}
              >
                {c.name}
              </button>
            ))}
          </div>
        </FilterGroup>
      )}

      <FilterGroup title="Үнэ">
        <form onSubmit={applyPrice} className="space-y-2" key={`${params.minPrice}-${params.maxPrice}`}>
          <div className="flex items-center gap-2">
            <input
              name="min"
              inputMode="numeric"
              placeholder={formatMnt(facets.minPrice)}
              defaultValue={params.minPrice ?? ""}
              aria-label="Доод үнэ"
              className="h-9 w-full rounded-lg border border-input bg-card px-2.5 tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            />
            <span className="text-muted-foreground">–</span>
            <input
              name="max"
              inputMode="numeric"
              placeholder={formatMnt(facets.maxPrice)}
              defaultValue={params.maxPrice ?? ""}
              aria-label="Дээд үнэ"
              className="h-9 w-full rounded-lg border border-input bg-card px-2.5 tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            />
          </div>
          <Button type="submit" variant="outline" size="sm" className="w-full rounded-full">
            Хэрэглэх
          </Button>
        </form>
      </FilterGroup>

      {facets.colors.length > 0 && (
        <FilterGroup title="Өнгө">
          <div className="flex flex-wrap gap-2">
            {facets.colors.map((c) => {
              const on = params.colors.includes(c.name);
              return (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ colors: toggle(params.colors, c.name) })}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:bg-muted",
                    on && "border-foreground bg-muted",
                  )}
                >
                  <span className="size-3 rounded-full border border-black/10" style={{ background: c.hex }} />
                  {c.name}
                </button>
              );
            })}
          </div>
        </FilterGroup>
      )}

      {facets.sizes.length > 0 && (
        <FilterGroup title="Хэмжээ">
          <div className="flex flex-wrap gap-2">
            {facets.sizes.map((s) => {
              const on = params.sizes.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ sizes: toggle(params.sizes, s) })}
                  className={cn("min-w-10 rounded-full border px-3 py-1 text-xs hover:bg-muted", on && "border-foreground bg-muted")}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </FilterGroup>
      )}

      <FilterGroup title="Үнэлгээ">
        <div className="flex flex-col gap-2">
          {RATING_OPTIONS.map((r) => (
            <div key={r} className="flex items-center gap-2">
              <Checkbox
                id={`rating-${r}`}
                checked={params.minRating === r}
                onCheckedChange={(v) => update({ minRating: v ? r : undefined })}
              />
              <Label htmlFor={`rating-${r}`} className="font-normal">
                {r}+ од
              </Label>
            </div>
          ))}
        </div>
      </FilterGroup>

      <FilterGroup title="Нөөц">
        <div className="flex items-center gap-2">
          <Checkbox id="in-stock" checked={params.inStock} onCheckedChange={(v) => update({ inStock: Boolean(v) })} />
          <Label htmlFor="in-stock" className="font-normal">
            Зөвхөн нөөцтэй
          </Label>
        </div>
      </FilterGroup>
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-3 font-sans text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

export function FilterSidebar({ facets, fixedCategory }: { facets: Facets; fixedCategory?: string }) {
  return (
    <aside className="hidden lg:block" aria-label="Шүүлтүүр">
      <FilterPanel facets={facets} fixedCategory={fixedCategory} />
    </aside>
  );
}

export function MobileFilters({ facets, fixedCategory, activeCount }: { facets: Facets; fixedCategory?: string; activeCount: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="outline" className="h-9 rounded-full lg:hidden" />}>
        <SlidersHorizontal /> Шүүлтүүр{activeCount > 0 && ` (${activeCount})`}
      </SheetTrigger>
      <SheetContent side="left" className="w-80 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Шүүлтүүр</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-8">
          <FilterPanel facets={facets} fixedCategory={fixedCategory} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export type Chip = { key: string; label: string; href: string };

export function ActiveChips({ chips, clearHref }: { chips: Chip[]; clearHref: string }) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <Link
          key={c.key}
          href={c.href}
          scroll={false}
          replace
          className="flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs hover:bg-secondary"
          aria-label={`Шүүлтүүр арилгах: ${c.label}`}
        >
          {c.label} <X className="size-3" />
        </Link>
      ))}
      <Link href={clearHref} scroll={false} replace className="px-2 text-xs text-muted-foreground underline underline-offset-4">
        Бүгдийг арилгах
      </Link>
    </div>
  );
}
