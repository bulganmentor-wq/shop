import type { Metadata } from "next";
import { VisualSearch } from "@/components/shop/visual-search";
import { getActiveCatalog } from "@/server/catalog";

export const metadata: Metadata = {
  title: "Зургаар хайх",
  description: "Таалагдсан өрөөний зургаа оруулаад төстэй барааг олоорой.",
};

export default async function VisualSearchPage() {
  const catalog = await getActiveCatalog();
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Зургаар хайх</h1>
      <p className="mt-2 max-w-prose text-muted-foreground">Таалагдсан өрөө, интерьерийн зургаа оруулаарай. Бид төстэй хэв маягтай барааг санал болгоно.</p>
      <VisualSearch catalog={catalog} />
    </main>
  );
}
