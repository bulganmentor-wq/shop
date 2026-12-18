import { Suspense } from "react";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { CartDrawer } from "@/components/shop/cart";
import { CompareTray } from "@/components/shop/saved";
import { Stylist } from "@/components/stylist/stylist";

export default function ShopLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Header />
      <div className="flex flex-1 flex-col">{children}</div>
      <Footer />
      <CartDrawer />
      <Suspense fallback={null}>
        <CompareTray />
      </Suspense>
      <Suspense fallback={null}>
        <Stylist />
      </Suspense>
    </>
  );
}
