import { STORE_NAME } from "@/lib/constants";
import { OG_SIZE, ogCard } from "@/lib/og";
import { getActiveCatalog, getCategories } from "@/server/catalog";

export const alt = `${STORE_NAME} ангилал`;
export const size = OG_SIZE;
export const contentType = "image/png";

export async function generateStaticParams() {
  return (await getCategories()).map((c) => ({ slug: c.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  const count = (await getActiveCatalog()).filter((p) => p.categorySlug === slug).length;
  return ogCard({ eyebrow: "Ангилал", title: cat?.name ?? STORE_NAME, subtitle: cat ? `${count} бараа${cat.description ? ` · ${cat.description}` : ""}` : undefined });
}
