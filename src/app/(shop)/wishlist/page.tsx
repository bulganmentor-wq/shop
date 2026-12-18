import type { Metadata } from "next";
import Link from "next/link";
import { ProductGrid } from "@/components/shop/product-card";
import { buttonVariants } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/guards";
import { cn } from "@/lib/utils";
import { getActiveCatalog } from "@/server/catalog";
import { getWishlistIds } from "@/server/wishlist";

export const metadata: Metadata = { title: "Хүслийн жагсаалт", robots: { index: false } };

export default async function WishlistPage() {
  await requireUser("/wishlist");
  const [ids, catalog] = await Promise.all([getWishlistIds(), getActiveCatalog()]);
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const items = ids.map((id) => byId.get(id)).filter((p) => p != null);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl">Хүслийн жагсаалт</h1>
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-6 py-20 text-center">
          <p className="font-serif text-2xl">Одоогоор хадгалсан бараа алга</p>
          <p className="mt-2 text-sm text-muted-foreground">Барааны зүрхэн тэмдэг дээр дарж хадгална.</p>
          <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "mt-6 rounded-full")}>
            Дэлгүүр үзэх
          </Link>
        </div>
      ) : (
        <ProductGrid products={items} />
      )}
    </main>
  );
}
