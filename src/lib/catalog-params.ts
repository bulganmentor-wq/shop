/**
 * Listing state <-> URL. All filter/sort/page state lives in the query string
 * (PDF §7), so a shared or reloaded URL restores the exact view.
 */
export const SORT_KEYS = ["featured", "newest", "price-asc", "price-desc", "rating"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export const SORT_LABELS: Record<SortKey, string> = {
  featured: "Онцлох",
  newest: "Шинэ",
  "price-asc": "Үнэ: багаас их",
  "price-desc": "Үнэ: ихээс бага",
  rating: "Үнэлгээ өндөр",
};

export const RATING_OPTIONS = [4.8, 4.5] as const;

export type ListingParams = {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  colors: string[];
  sizes: string[];
  minRating?: number;
  inStock: boolean;
  under?: number;
  newIn: boolean;
  sort: SortKey;
  page: number;
};

type Raw = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const all = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const posInt = (v: string | undefined, max = 1_000_000_000) => {
  if (!v || !/^\d{1,10}$/.test(v)) return undefined;
  const n = Number(v);
  return n > 0 && n <= max ? n : undefined;
};

export function parseListingParams(raw: Raw): ListingParams {
  const sortRaw = first(raw.sort);
  const rating = Number(first(raw.rating));
  const q = first(raw.q)?.trim().slice(0, 80);
  return {
    q: q || undefined,
    category: first(raw.category)?.match(/^[a-z0-9-]{1,60}$/)?.[0],
    minPrice: posInt(first(raw.min)),
    maxPrice: posInt(first(raw.max)),
    colors: all(raw.color).map((c) => c.slice(0, 40)).slice(0, 10),
    sizes: all(raw.size).map((s) => s.slice(0, 10)).slice(0, 10),
    minRating: (RATING_OPTIONS as readonly number[]).includes(rating) ? rating : undefined,
    inStock: first(raw.stock) === "1",
    under: posInt(first(raw.under)),
    newIn: first(raw.new) === "1",
    sort: (SORT_KEYS as readonly string[]).includes(sortRaw ?? "") ? (sortRaw as SortKey) : "featured",
    page: posInt(first(raw.page), 1000) ?? 1,
  };
}

/** Serialises params back to a query string (defaults omitted, page reset unless kept). */
export function toQuery(p: Partial<ListingParams>, omitCategory = false): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.category && !omitCategory) sp.set("category", p.category);
  if (p.minPrice) sp.set("min", String(p.minPrice));
  if (p.maxPrice) sp.set("max", String(p.maxPrice));
  p.colors?.forEach((c) => sp.append("color", c));
  p.sizes?.forEach((s) => sp.append("size", s));
  if (p.minRating) sp.set("rating", String(p.minRating));
  if (p.inStock) sp.set("stock", "1");
  if (p.under) sp.set("under", String(p.under));
  if (p.newIn) sp.set("new", "1");
  if (p.sort && p.sort !== "featured") sp.set("sort", p.sort);
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const s = sp.toString();
  return s ? `?${s}` : "";
}
