import type { Metadata } from "next";
import { Suspense } from "react";
import { CartPageView } from "@/components/shop/cart-page";
import { PageSkeleton } from "@/components/shop/page-skeleton";
import { getCart } from "@/server/cart";

export const metadata: Metadata = { title: "Сагс", robots: { index: false } };

async function CartData() {
  return <CartPageView initial={await getCart()} />;
}

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl">Сагс</h1>
      <Suspense fallback={<PageSkeleton />}>
        <CartData />
      </Suspense>
    </main>
  );
}
