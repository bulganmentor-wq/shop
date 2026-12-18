import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CatalogListing, ListingSkeleton } from "@/components/shop/catalog-listing";
import { STORE_NAME } from "@/lib/constants";
import { getCategories } from "@/server/catalog";

export async function generateStaticParams() {
  const cats = await getCategories();
  return cats.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) return { title: "Ангилал олдсонгүй" };
  return {
    title: cat.name,
    description: cat.description ?? undefined,
    alternates: { canonical: `/categories/${cat.slug}` },
    // og:image comes from ./opengraph-image.tsx
    openGraph: { title: `${cat.name} · ${STORE_NAME}`, description: cat.description ?? undefined, url: `/categories/${cat.slug}` },
  };
}

export default function CategoryPage({ params, searchParams }: PageProps<"/categories/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <Suspense fallback={<CategorySkeleton />}>
        <CategoryContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CategoryContent({ params, searchParams }: Pick<PageProps<"/categories/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) notFound();
  return (
    <>
      <header className="mb-10 max-w-2xl">
        <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase">Ангилал</p>
        <h1 className="mt-2 text-4xl sm:text-5xl">{cat.name}</h1>
        {cat.description && <p className="mt-3 text-muted-foreground">{cat.description}</p>}
      </header>
      <Suspense fallback={<ListingSkeleton />}>
        <CatalogListing searchParams={searchParams} basePath={`/categories/${cat.slug}`} fixedCategory={cat.slug} />
      </Suspense>
    </>
  );
}

function CategorySkeleton() {
  return (
    <>
      <div className="mb-10 space-y-3">
        <div className="h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="h-12 w-64 animate-pulse rounded-lg bg-muted" />
      </div>
      <ListingSkeleton />
    </>
  );
}
