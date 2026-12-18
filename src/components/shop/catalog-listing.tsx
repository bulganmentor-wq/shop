import Link from "next/link";
import { ProductGrid } from "@/components/shop/product-card";
import { ActiveChips, FilterSidebar, MobileFilters, SortSelect, type Chip, type Facets } from "@/components/shop/listing-controls";
import { parseListingParams, toQuery, type ListingParams } from "@/lib/catalog-params";
import { PRODUCTS_PER_PAGE } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { applyFilters, facetsOf, getActiveCatalog, getCategories, searchProductIds } from "@/server/catalog";

type RawParams = Record<string, string | string[] | undefined>;

/**
 * Server-rendered listing: every filter/sort/page value is read from the URL,
 * so reload, back/forward and shared links restore the same view.
 */
export async function CatalogListing({
  searchParams,
  basePath,
  fixedCategory,
}: {
  searchParams: Promise<RawParams>;
  basePath: string;
  fixedCategory?: string;
}) {
  const raw = await searchParams;
  const params: ListingParams = { ...parseListingParams(raw), ...(fixedCategory ? { category: fixedCategory } : {}) };

  const [catalog, categories, searchIds] = await Promise.all([
    getActiveCatalog(),
    getCategories(),
    params.q ? searchProductIds(params.q) : Promise.resolve(undefined),
  ]);

  const filtered = applyFilters(catalog, params, searchIds);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PRODUCTS_PER_PAGE));
  const page = Math.min(params.page, pageCount);
  const visible = filtered.slice((page - 1) * PRODUCTS_PER_PAGE, page * PRODUCTS_PER_PAGE);

  const scope = fixedCategory ? catalog.filter((p) => p.categorySlug === fixedCategory) : catalog;
  const facets: Facets = { ...facetsOf(scope), categories: categories.map((c) => ({ slug: c.slug, name: c.name })) };

  const omit = Boolean(fixedCategory);
  const href = (patch: Partial<ListingParams>) => `${basePath}${toQuery({ ...params, page: 1, ...patch }, omit)}`;
  const chips: Chip[] = [];
  if (params.q) chips.push({ key: "q", label: `“${params.q}”`, href: href({ q: undefined }) });
  if (params.category && !fixedCategory) {
    const name = categories.find((c) => c.slug === params.category)?.name ?? params.category;
    chips.push({ key: "cat", label: name, href: href({ category: undefined }) });
  }
  if (params.minPrice || params.maxPrice)
    chips.push({
      key: "price",
      label: `${params.minPrice ? formatMnt(params.minPrice) : "0₮"} – ${params.maxPrice ? formatMnt(params.maxPrice) : "∞"}`,
      href: href({ minPrice: undefined, maxPrice: undefined }),
    });
  if (params.under) chips.push({ key: "under", label: `${formatMnt(params.under)}-өөс доош`, href: href({ under: undefined }) });
  params.colors.forEach((c) => chips.push({ key: `c-${c}`, label: c, href: href({ colors: params.colors.filter((x) => x !== c) }) }));
  params.sizes.forEach((s) => chips.push({ key: `s-${s}`, label: s, href: href({ sizes: params.sizes.filter((x) => x !== s) }) }));
  if (params.minRating) chips.push({ key: "rating", label: `${params.minRating}+ од`, href: href({ minRating: undefined }) });
  if (params.inStock) chips.push({ key: "stock", label: "Нөөцтэй", href: href({ inStock: false }) });
  if (params.newIn) chips.push({ key: "new", label: "Шинэ", href: href({ newIn: false }) });

  return (
    <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
      <FilterSidebar facets={facets} fixedCategory={fixedCategory} />
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <MobileFilters facets={facets} fixedCategory={fixedCategory} activeCount={chips.length} />
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {filtered.length} бараа
            </p>
          </div>
          <SortSelect fixedCategory={fixedCategory} />
        </div>
        <ActiveChips chips={chips} clearHref={params.q ? `${basePath}?q=${encodeURIComponent(params.q)}` : basePath} />

        {visible.length > 0 ? (
          <ProductGrid products={visible} priorityCount={3} />
        ) : (
          <div className="rounded-2xl border border-dashed px-6 py-20 text-center">
            <p className="font-serif text-2xl">Тохирох бараа олдсонгүй</p>
            <p className="mt-2 text-sm text-muted-foreground">Шүүлтүүрээ багасгаад дахин оролдоно уу.</p>
            <Link href={basePath} className="mt-6 inline-block text-sm underline underline-offset-4">
              Бүх шүүлтүүрийг арилгах
            </Link>
          </div>
        )}

        {pageCount > 1 && (
          <nav aria-label="Хуудаслалт" className="flex items-center justify-center gap-1 pt-6">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
              <Link
                key={n}
                href={`${basePath}${toQuery({ ...params, page: n }, omit)}`}
                aria-current={n === page ? "page" : undefined}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full text-sm tabular-nums hover:bg-muted",
                  n === page && "bg-foreground text-background hover:bg-foreground",
                )}
              >
                {n}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

export function ListingSkeleton() {
  return (
    <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
      <div className="hidden space-y-4 lg:block">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-4/5 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
