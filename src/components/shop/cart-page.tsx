"use client";

import Link from "next/link";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import { DELIVERY, FREE_SHIPPING_THRESHOLD_MNT } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Cart } from "@/server/cart";
import { CartHydrator, CartLines, FreeShippingBar } from "./cart";
import { useStore } from "./store";

export function CartPageView({ initial }: { initial: Cart }) {
  const ready = useStore((s) => s.cartReady);
  const stored = useStore((s) => s.cart);
  const cart = ready ? stored : initial;
  const blocked = cart.lines.some((l) => !l.available);
  const shipping = cart.subtotalMnt >= FREE_SHIPPING_THRESHOLD_MNT ? 0 : DELIVERY.standard.priceMnt;

  return (
    <>
      <CartHydrator cart={initial} />
      {cart.lines.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-6 py-20 text-center">
          <p className="font-serif text-2xl">Сагс хоосон байна</p>
          <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "mt-6 rounded-full")}>
            Дэлгүүр үзэх
          </Link>
        </div>
      ) : (
        <div className="grid gap-12 lg:grid-cols-[1fr_360px]">
          <CartLines lines={cart.lines} />
          <aside className="h-fit space-y-5 rounded-2xl bg-card p-6 ring-1 ring-border lg:sticky lg:top-24">
            <FreeShippingBar subtotal={cart.subtotalMnt} />
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Барааны дүн</dt>
                <dd className="tabular-nums">{formatMnt(cart.subtotalMnt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Хүргэлт (стандарт)</dt>
                <dd className="tabular-nums">{shipping === 0 ? "Үнэгүй" : formatMnt(shipping)}</dd>
              </div>
              <div className="flex justify-between border-t pt-3 text-base">
                <dt>Нийт</dt>
                <dd className="tabular-nums">{formatMnt(cart.subtotalMnt + shipping)}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">Үнэд НӨАТ багтсан. Хүргэлтийн төрлийг дараагийн алхамд сонгоно.</p>
            <Link
              href="/checkout"
              aria-disabled={blocked}
              onClick={(e) => {
                if (blocked) {
                  e.preventDefault();
                  toast.error("Дууссан барааг сагснаас хасна уу.");
                }
              }}
              className={cn(buttonVariants({ size: "lg" }), "h-12 w-full rounded-full")}
            >
              Төлбөр рүү
            </Link>
          </aside>
        </div>
      )}
    </>
  );
}
