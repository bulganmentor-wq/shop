import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogListing, ListingSkeleton } from "@/components/shop/catalog-listing";

export const metadata: Metadata = {
  title: "Бүх бараа",
  description: "Тавилга, гэрэлтүүлэг, керамик, нэхмэл болон ноосон эдлэл — Maison-ийн бүх бараа.",
  alternates: { canonical: "/products" },
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <header className="mb-10">
        <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase">Дэлгүүр</p>
        <h1 className="mt-2 text-4xl sm:text-5xl">Бүх бараа</h1>
      </header>
      <Suspense fallback={<ListingSkeleton />}>
        <CatalogListing searchParams={searchParams} basePath="/products" />
      </Suspense>
    </main>
  );
}
