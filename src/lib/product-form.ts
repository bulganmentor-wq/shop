import type { EditorProduct } from "@/components/admin/product-editor";
import type { productMedia, products, productVariants } from "@/db/schema";

type P = typeof products.$inferSelect;
type V = typeof productVariants.$inferSelect;
type M = typeof productMedia.$inferSelect;

/** Blank editor state for a new product. */
export function blankProduct(): EditorProduct {
  return {
    name: "",
    slug: "",
    description: "",
    highlights: "",
    categoryId: null,
    brand: "Maison",
    tags: "",
    specs: [],
    colors: [],
    status: "draft",
    seoTitle: "",
    seoDescription: "",
    media: [],
    variants: [{ sku: "", color: "", size: "", price: "", compareAt: "", stock: "0", threshold: "3" }],
  };
}

/** Database rows → editor state (numbers as strings for inputs). */
export function productToForm(p: P, variants: V[], media: M[]): EditorProduct {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    highlights: p.highlights.join("\n"),
    categoryId: p.categoryId,
    brand: p.brand,
    tags: p.tags.join(", "),
    specs: p.specs.map(([k, v]) => [k, v]),
    colors: p.colors.map((c) => ({ name: c.name, hex: c.hex })),
    status: p.status,
    seoTitle: p.seoTitle ?? "",
    seoDescription: p.seoDescription ?? "",
    media: media.map((m) => ({ type: m.type, url: m.url, alt: m.alt })),
    variants: variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      color: v.color ?? "",
      size: v.size ?? "",
      price: String(v.priceMnt),
      compareAt: v.compareAtMnt == null ? "" : String(v.compareAtMnt),
      stock: String(v.stock),
      threshold: String(v.lowStockThreshold),
    })),
  };
}
