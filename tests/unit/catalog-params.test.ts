import { describe, expect, it } from "vitest";
import { parseListingParams, toQuery } from "@/lib/catalog-params";

describe("listing URL state", () => {
  it("round-trips every filter through the URL", () => {
    const qs = "?q=ноос&category=knitwear&min=50000&max=300000&color=Oat&color=Charcoal&size=M&rating=4.5&stock=1&sort=price-asc&page=2";
    const parsed = parseListingParams(Object.fromEntries(groupParams(new URLSearchParams(qs))));
    expect(parsed).toMatchObject({
      q: "ноос",
      category: "knitwear",
      minPrice: 50000,
      maxPrice: 300000,
      colors: ["Oat", "Charcoal"],
      sizes: ["M"],
      minRating: 4.5,
      inStock: true,
      sort: "price-asc",
      page: 2,
    });
    expect(decodeURIComponent(toQuery(parsed))).toBe(decodeURIComponent(qs.replace(/ /g, "+")));
  });

  it("ignores junk and falls back to defaults", () => {
    expect(parseListingParams({ sort: "drop", page: "-3", rating: "3", min: "abc", category: "../x" })).toMatchObject({
      sort: "featured",
      page: 1,
      minRating: undefined,
      minPrice: undefined,
      category: undefined,
    });
  });

  it("omits defaults", () => expect(toQuery({ sort: "featured", page: 1, colors: [], sizes: [] })).toBe(""));
});

function groupParams(sp: URLSearchParams) {
  const out = new Map<string, string | string[]>();
  for (const [k, v] of sp) {
    const prev = out.get(k);
    out.set(k, prev == null ? v : Array.isArray(prev) ? [...prev, v] : [prev, v]);
  }
  return out;
}
