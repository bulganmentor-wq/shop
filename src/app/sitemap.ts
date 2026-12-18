import type { MetadataRoute } from "next";
import { LEGAL_SLUGS } from "@/lib/legal";
import { getActiveCatalog, getCategories } from "@/server/catalog";

const base = () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");

/** Public, indexable pages only (no account, checkout, admin, auth). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = base();
  const [cats, products] = await Promise.all([getCategories(), getActiveCatalog()]);
  return [
    { url, changeFrequency: "daily", priority: 1 },
    { url: `${url}/products`, changeFrequency: "daily", priority: 0.8 },
    ...cats.map((c) => ({ url: `${url}/categories/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...products.map((p) => ({
      url: `${url}/products/${p.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.6,
      images: p.image ? [p.image] : undefined,
    })),
    ...LEGAL_SLUGS.map((s) => ({ url: `${url}/legal/${s}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
