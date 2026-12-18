import type { Metadata } from "next";
import { CompareView } from "@/components/shop/compare-view";
import { getActiveCatalog, getCatalogSpecs } from "@/server/catalog";

export const metadata: Metadata = { title: "Харьцуулах", robots: { index: false } };

export default async function ComparePage() {
  const [catalog, specs] = await Promise.all([getActiveCatalog(), getCatalogSpecs()]);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl">Харьцуулах</h1>
      <CompareView catalog={catalog} specs={specs} />
    </main>
  );
}
