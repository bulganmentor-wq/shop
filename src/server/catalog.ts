import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { categories, productMedia, products, productVariants, reviews } from "@/db/schema";
import type { ProductColor, ProductSpec } from "@/db/schema";
import type { ListingParams } from "@/lib/catalog-params";

/**
 * Storefront catalog. Everything here is `'use cache'` + cacheTag('products'),
 * cacheLife('hours'); admin writes and stock changes expire the tag.
 * Only `active` products are ever returned.
 */
export const CATALOG_TAG = "products";
export const REVIEWS_TAG = "reviews";

export type CatalogItem = {
  id: number;
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  brand: string;
  priceMnt: number;
  maxPriceMnt: number;
  compareAtMnt: number | null;
  image: string | null;
  hoverImage: string | null;
  colors: ProductColor[];
  sizes: string[];
  ratingAvg: number;
  ratingCount: number;
  inStock: boolean;
  tags: string[];
  position: number;
  createdAt: string;
};

export type Category = { id: number; slug: string; name: string; description: string | null; imageUrl: string | null };

export async function getCategories(): Promise<Category[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return db
    .select({
      id: categories.id,
      slug: categories.slug,
      name: categories.name,
      description: categories.description,
      imageUrl: categories.imageUrl,
    })
    .from(categories)
    .orderBy(asc(categories.position));
}

/** Whole active catalog (<500 items): drives listing filters, instant search, compare and cart hydration. */
export async function getActiveCatalog(): Promise<CatalogItem[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      brand: products.brand,
      categorySlug: categories.slug,
      categoryName: categories.name,
      colors: products.colors,
      ratingAvg: products.ratingAvg,
      ratingCount: products.ratingCount,
      tags: products.tags,
      position: products.position,
      createdAt: products.createdAt,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(eq(products.status, "active"))
    .orderBy(asc(products.position), asc(products.id));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [variants, media] = await Promise.all([
    db
      .select({
        productId: productVariants.productId,
        priceMnt: productVariants.priceMnt,
        compareAtMnt: productVariants.compareAtMnt,
        size: productVariants.size,
        stock: productVariants.stock,
        position: productVariants.position,
      })
      .from(productVariants)
      .where(inArray(productVariants.productId, ids))
      .orderBy(asc(productVariants.position)),
    db
      .select({ productId: productMedia.productId, url: productMedia.url, type: productMedia.type })
      .from(productMedia)
      .where(and(inArray(productMedia.productId, ids), eq(productMedia.type, "image")))
      .orderBy(asc(productMedia.position)),
  ]);

  return rows.flatMap((r) => {
    const vs = variants.filter((v) => v.productId === r.id);
    if (vs.length === 0) return []; // a product without variants cannot be sold
    const imgs = media.filter((m) => m.productId === r.id).map((m) => m.url);
    const prices = vs.map((v) => v.priceMnt);
    const cheapest = vs.reduce((a, b) => (b.priceMnt < a.priceMnt ? b : a));
    return [
      {
        id: r.id,
        slug: r.slug,
        name: r.name,
        brand: r.brand,
        categorySlug: r.categorySlug,
        categoryName: r.categoryName,
        priceMnt: Math.min(...prices),
        maxPriceMnt: Math.max(...prices),
        compareAtMnt: cheapest.compareAtMnt,
        image: imgs[0] ?? r.colors[0]?.image ?? null,
        hoverImage: imgs[1] ?? null,
        colors: r.colors,
        sizes: [...new Set(vs.map((v) => v.size).filter((s): s is string => Boolean(s)))],
        ratingAvg: Number(r.ratingAvg),
        ratingCount: r.ratingCount,
        inStock: vs.some((v) => v.stock > 0),
        tags: r.tags,
        position: r.position,
        createdAt: r.createdAt.toISOString(),
      },
    ];
  });
}

/**
 * Full-text + trigram search over active products (Mongolian-friendly):
 * 'simple' tsvector with prefix matching, plus pg_trgm similarity on the name.
 * Returns ids ranked by relevance.
 */
export async function searchProductIds(q: string): Promise<number[]> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");

  const tokens = q
    .toLowerCase()
    .normalize("NFC")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .slice(0, 6);
  if (tokens.length === 0) return [];
  // Each token as a prefix term; tokens are letters/digits only (no tsquery syntax).
  const tsq = tokens.map((t) => `${t}:*`).join(" & ");
  const phrase = tokens.join(" ");

  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(
      and(
        eq(products.status, "active"),
        sql`(${products.searchTsv} @@ to_tsquery('simple', ${tsq}) OR similarity(${products.name}, ${phrase}) > 0.2 OR ${products.name} ILIKE ${"%" + phrase + "%"})`,
      ),
    )
    .orderBy(
      desc(sql`ts_rank(${products.searchTsv}, to_tsquery('simple', ${tsq})) + similarity(${products.name}, ${phrase})`),
    )
    .limit(60);
  return rows.map((r) => r.id);
}

// ─── Listing (filters live in the URL) ──────────────────────────────────────

const NEW_IN_DAYS = 45;

export function applyFilters(items: CatalogItem[], f: ListingParams, searchIds?: number[]): CatalogItem[] {
  let out = items;
  if (searchIds) {
    const rank = new Map(searchIds.map((id, i) => [id, i]));
    const q = f.q?.toLowerCase().trim() ?? "";
    // Extra matches on category and colour names (PDF §9).
    out = out.filter(
      (p) =>
        rank.has(p.id) ||
        (q.length > 1 &&
          (p.categoryName.toLowerCase().includes(q) || p.colors.some((c) => c.name.toLowerCase().includes(q)))),
    );
    if (f.sort === "featured") out = [...out].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }
  if (f.category) out = out.filter((p) => p.categorySlug === f.category);
  if (f.minPrice != null) out = out.filter((p) => p.priceMnt >= f.minPrice!);
  if (f.maxPrice != null) out = out.filter((p) => p.priceMnt <= f.maxPrice!);
  if (f.under != null) out = out.filter((p) => p.priceMnt < f.under!);
  if (f.colors?.length) out = out.filter((p) => p.colors.some((c) => f.colors!.includes(c.name)));
  if (f.sizes?.length) out = out.filter((p) => p.sizes.some((s) => f.sizes!.includes(s)));
  if (f.minRating) out = out.filter((p) => p.ratingAvg >= f.minRating!);
  if (f.inStock) out = out.filter((p) => p.inStock);
  if (f.newIn) {
    const cutoff = Date.now() - NEW_IN_DAYS * 86_400_000;
    const recent = out.filter((p) => Date.parse(p.createdAt) >= cutoff);
    out = recent.length > 0 ? recent : out;
  }

  const sorted = [...out];
  switch (f.sort) {
    case "newest":
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
      break;
    case "price-asc":
      sorted.sort((a, b) => a.priceMnt - b.priceMnt);
      break;
    case "price-desc":
      sorted.sort((a, b) => b.priceMnt - a.priceMnt);
      break;
    case "rating":
      sorted.sort((a, b) => b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount);
      break;
    default:
      if (!searchIds) sorted.sort((a, b) => a.position - b.position || a.id - b.id);
  }
  return sorted;
}

/** Facet values present in the active catalog, for the filter sidebar. */
export function facetsOf(items: CatalogItem[]) {
  const colors = new Map<string, string>();
  const sizes = new Set<string>();
  for (const p of items) {
    p.colors.forEach((c) => colors.set(c.name, c.hex));
    p.sizes.forEach((s) => sizes.add(s));
  }
  const SIZE_ORDER = ["XS", "S", "M", "L", "XL"];
  const prices = items.map((p) => p.priceMnt);
  return {
    colors: [...colors].map(([name, hex]) => ({ name, hex })),
    sizes: [...sizes].sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b)),
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
  };
}

// ─── Product detail ─────────────────────────────────────────────────────────

export type ProductDetail = {
  id: number;
  slug: string;
  name: string;
  description: string;
  highlights: string[];
  brand: string;
  tags: string[];
  specs: ProductSpec[];
  colors: ProductColor[];
  category: { slug: string; name: string };
  ratingAvg: number;
  ratingCount: number;
  seoTitle: string | null;
  seoDescription: string | null;
  variants: {
    id: number;
    sku: string;
    color: string | null;
    size: string | null;
    priceMnt: number;
    compareAtMnt: number | null;
    stock: number;
    lowStockThreshold: number;
  }[];
  media: { type: "image" | "video"; url: string; alt: string }[];
};

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  "use cache";
  cacheTag(CATALOG_TAG, `product:${slug}`);
  cacheLife("hours");

  const [p] = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      highlights: products.highlights,
      brand: products.brand,
      tags: products.tags,
      specs: products.specs,
      colors: products.colors,
      ratingAvg: products.ratingAvg,
      ratingCount: products.ratingCount,
      seoTitle: products.seoTitle,
      seoDescription: products.seoDescription,
      categorySlug: categories.slug,
      categoryName: categories.name,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(and(eq(products.slug, slug), eq(products.status, "active")))
    .limit(1);
  if (!p) return null;

  const [variants, media] = await Promise.all([
    db
      .select({
        id: productVariants.id,
        sku: productVariants.sku,
        color: productVariants.color,
        size: productVariants.size,
        priceMnt: productVariants.priceMnt,
        compareAtMnt: productVariants.compareAtMnt,
        stock: productVariants.stock,
        lowStockThreshold: productVariants.lowStockThreshold,
      })
      .from(productVariants)
      .where(eq(productVariants.productId, p.id))
      .orderBy(asc(productVariants.position)),
    db
      .select({ type: productMedia.type, url: productMedia.url, alt: productMedia.alt })
      .from(productMedia)
      .where(eq(productMedia.productId, p.id))
      .orderBy(asc(productMedia.position)),
  ]);
  if (variants.length === 0) return null;

  const { categorySlug, categoryName, ...rest } = p;
  return {
    ...rest,
    ratingAvg: Number(p.ratingAvg),
    category: { slug: categorySlug, name: categoryName },
    variants,
    media,
  };
}

export type ProductReviews = {
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  items: { id: number; authorName: string; rating: number; title: string; body: string; createdAt: string }[];
};

export async function getProductReviews(productId: number): Promise<ProductReviews> {
  "use cache";
  cacheTag(REVIEWS_TAG, `reviews:${productId}`);
  cacheLife("hours");

  const [dist, items] = await Promise.all([
    db
      .select({ rating: reviews.rating, n: sql<number>`count(*)::int` })
      .from(reviews)
      .where(eq(reviews.productId, productId))
      .groupBy(reviews.rating),
    db
      .select({
        id: reviews.id,
        authorName: reviews.authorName,
        rating: reviews.rating,
        title: reviews.title,
        body: reviews.body,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .where(eq(reviews.productId, productId))
      .orderBy(desc(reviews.createdAt), desc(reviews.id))
      .limit(20),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as ProductReviews["distribution"];
  for (const d of dist) distribution[d.rating as 1 | 2 | 3 | 4 | 5] = d.n;
  return { distribution, items: items.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
}

/** 4 similar products: same category first, then the rest of the catalog. */
export function similarTo(items: CatalogItem[], product: { id: number; categorySlug: string }, n = 4) {
  const same = items.filter((p) => p.id !== product.id && p.categorySlug === product.categorySlug);
  const others = items.filter((p) => p.id !== product.id && p.categorySlug !== product.categorySlug);
  return [...same, ...others].slice(0, n);
}

/** Specs of every active product, keyed by id (compare page). */
export async function getCatalogSpecs(): Promise<Record<number, ProductSpec[]>> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const rows = await db
    .select({ id: products.id, specs: products.specs })
    .from(products)
    .where(eq(products.status, "active"));
  return Object.fromEntries(rows.map((r) => [r.id, r.specs]));
}
