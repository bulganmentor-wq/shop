import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/cache", () => ({ cacheTag: () => {}, cacheLife: () => {} }));

import { parseListingParams } from "@/lib/catalog-params";
import { applyFilters, type CatalogItem } from "@/server/catalog";

const item = (o: Partial<CatalogItem> & { id: number }): CatalogItem => ({
  slug: `p${o.id}`,
  name: `Бараа ${o.id}`,
  categorySlug: "knitwear",
  categoryName: "Ноосон хувцас",
  brand: "Maison",
  priceMnt: 100_000,
  maxPriceMnt: 100_000,
  compareAtMnt: null,
  image: null,
  hoverImage: null,
  colors: [],
  sizes: [],
  ratingAvg: 4.6,
  ratingCount: 3,
  inStock: true,
  tags: [],
  position: o.id,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...o,
});

const items = [
  item({ id: 1, priceMnt: 229_000, colors: [{ name: "Oat", hex: "#ddd" }], sizes: ["S", "M"] }),
  item({ id: 2, priceMnt: 329_000, colors: [{ name: "Camel", hex: "#c90" }], sizes: ["M"], ratingAvg: 4.9 }),
  item({ id: 3, priceMnt: 68_000, categorySlug: "ceramics", inStock: false }),
  item({ id: 4, priceMnt: 85_000, colors: [{ name: "Oat", hex: "#ddd" }], ratingAvg: 4.2 }),
];

const fromUrl = (qs: string) => {
  const sp = new URLSearchParams(qs);
  const raw: Record<string, string | string[]> = {};
  for (const k of new Set(sp.keys())) {
    const v = sp.getAll(k);
    raw[k] = v.length > 1 ? v : v[0];
  }
  return applyFilters(items, parseListingParams(raw)).map((p) => p.id);
};

describe("listing filters restored from the URL", () => {
  it("category + colour + sort", () => expect(fromUrl("category=knitwear&color=Oat&sort=price-desc")).toEqual([1, 4]));
  it("price range + size", () => expect(fromUrl("min=200000&max=300000&size=M")).toEqual([1]));
  it("rating + in stock", () => expect(fromUrl("rating=4.5&stock=1&sort=rating")).toEqual([2, 1]));
  it("gifts under 100,000₮", () => expect(fromUrl("under=100000")).toEqual([3, 4]));
  it("same URL → same result (deterministic)", () => expect(fromUrl("color=Oat")).toEqual(fromUrl("color=Oat")));
});
