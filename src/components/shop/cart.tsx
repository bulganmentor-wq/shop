"use client";

import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FREE_SHIPPING_THRESHOLD_MNT, MAX_LINE_QTY } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Cart, CartLine } from "@/server/cart";
import { addToCart, setCartQty, type CartResult } from "@/server/cart-actions";
import { getStore, setStore, useStore } from "./store";

/** Seeds the client store with the server-rendered cart. */
export function CartHydrator({ cart }: { cart: Cart }) {
  const seeded = useRef<Cart | null>(null);
  useEffect(() => {
    if (seeded.current === cart) return;
    seeded.current = cart;
    setStore({ cart, cartReady: true });
  }, [cart]);
  return null;
}

function totals(lines: CartLine[]): Cart {
  return {
    lines,
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotalMnt: lines.filter((l) => l.available).reduce((s, l) => s + l.priceMnt * l.qty, 0),
  };
}

function apply(res: CartResult, rollback: Cart) {
  if (res.ok) {
    setStore({ cart: res.cart });
    if (res.message) toast(res.message);
    return true;
  }
  setStore({ cart: res.cart ?? rollback });
  toast.error(res.error);
  return false;
}

/** Add from the product page: server action, then open the drawer. */
export async function addLine(variantId: number, qty: number) {
  const before = getStore().cart;
  const res = await addToCart(variantId, qty);
  if (apply(res, before)) setStore({ drawerOpen: true });
  return res.ok;
}

/** Optimistic quantity change with rollback on failure. */
export async function changeQty(variantId: number, qty: number) {
  const before = getStore().cart;
  const lines = before.lines
    .map((l) => (l.variantId === variantId ? { ...l, qty } : l))
    .filter((l) => l.qty > 0);
  setStore({ cart: totals(lines) });
  apply(await setCartQty(variantId, qty), before);
}

export function CartButton() {
  const count = useStore((s) => s.cart.count);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Сагс, ${count} бараа`}
      onClick={() => setStore({ drawerOpen: true })}
      className="relative"
    >
      <ShoppingBag className="size-5" />
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 grid size-4.5 place-items-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground tabular-nums">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Button>
  );
}

export function FreeShippingBar({ subtotal }: { subtotal: number }) {
  const left = FREE_SHIPPING_THRESHOLD_MNT - subtotal;
  const pct = Math.min(100, (subtotal / FREE_SHIPPING_THRESHOLD_MNT) * 100);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {left > 0 ? (
          <>
            Үнэгүй хүргэлт хүртэл <span className="text-foreground tabular-nums">{formatMnt(left)}</span> дутуу
          </>
        ) : (
          "Танд үнэгүй хүргэлт олгогдлоо"
        )}
      </p>
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-caramel transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function CartLines({ lines, compact }: { lines: CartLine[]; compact?: boolean }) {
  const [, start] = useTransition();
  return (
    <ul className="divide-y">
      {lines.map((l) => (
        <li key={l.variantId} className={cn("flex gap-4 py-4", !l.available && "opacity-60")}>
          <Link
            href={`/products/${l.slug}`}
            onClick={() => setStore({ drawerOpen: false })}
            className={cn("relative shrink-0 overflow-hidden rounded-xl bg-muted", compact ? "h-24 w-20" : "h-32 w-26")}
          >
            {l.image && <Image src={l.image} alt={l.name} fill sizes="104px" className="object-cover" />}
          </Link>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/products/${l.slug}`} onClick={() => setStore({ drawerOpen: false })} className="line-clamp-2 text-sm font-medium hover:underline">
                  {l.name}
                </Link>
                <p className="mt-0.5 text-xs text-muted-foreground">{[l.color, l.size].filter(Boolean).join(" · ")}</p>
              </div>
              <p className="text-sm tabular-nums">{formatMnt(l.priceMnt * l.qty)}</p>
            </div>
            {!l.available && (
              <p className="mt-1 text-xs text-destructive">
                {l.stock > 0 ? `Нөөцөд зөвхөн ${l.stock} ширхэг үлдсэн` : "Дууссан — сагснаас хасна уу"}
              </p>
            )}
            <div className="mt-auto flex items-center justify-between pt-2">
              <div className="flex h-8 items-center rounded-full border" aria-label={`${l.name} тоо ширхэг`}>
                <button
                  type="button"
                  aria-label="Хасах"
                  className="flex size-8 items-center justify-center disabled:opacity-40"
                  disabled={l.qty <= 1}
                  onClick={() => start(() => changeQty(l.variantId, l.qty - 1))}
                >
                  <Minus className="size-3.5" />
                </button>
                <span className="w-6 text-center text-sm tabular-nums">{l.qty}</span>
                <button
                  type="button"
                  aria-label="Нэмэх"
                  className="flex size-8 items-center justify-center disabled:opacity-40"
                  disabled={l.qty >= Math.min(MAX_LINE_QTY, l.stock)}
                  onClick={() => start(() => changeQty(l.variantId, l.qty + 1))}
                >
                  <Plus className="size-3.5" />
                </button>
              </div>
              <button
                type="button"
                aria-label={`${l.name}-г хасах`}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => start(() => changeQty(l.variantId, 0))}
              >
                <Trash2 className="size-3.5" /> Хасах
              </button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CartDrawer() {
  const open = useStore((s) => s.drawerOpen);
  const cart = useStore((s) => s.cart);
  const blocked = cart.lines.some((l) => !l.available);
  return (
    <Sheet open={open} onOpenChange={(o) => setStore({ drawerOpen: o })}>
      <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Сагс ({cart.count})</SheetTitle>
        </SheetHeader>
        {cart.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <ShoppingBag className="size-10 text-muted-foreground" />
            <p className="font-serif text-xl">Сагс хоосон байна</p>
            <Link
              href="/products"
              onClick={() => setStore({ drawerOpen: false })}
              className={cn(buttonVariants({ variant: "outline" }), "rounded-full")}
            >
              Дэлгүүр үзэх
            </Link>
          </div>
        ) : (
          <>
            <div className="px-4">
              <FreeShippingBar subtotal={cart.subtotalMnt} />
            </div>
            <div className="flex-1 overflow-y-auto px-4">
              <CartLines lines={cart.lines} compact />
            </div>
            <SheetFooter className="border-t">
              <div className="flex justify-between text-sm">
                <span>Дүн</span>
                <span className="tabular-nums">{formatMnt(cart.subtotalMnt)}</span>
              </div>
              <p className="text-xs text-muted-foreground">Хүргэлтийн төлбөрийг дараагийн алхамд тооцно. Үнэд НӨАТ багтсан.</p>
              <Link
                href="/checkout"
                aria-disabled={blocked}
                onClick={(e) => {
                  if (blocked) {
                    e.preventDefault();
                    toast.error("Дууссан барааг сагснаас хасна уу.");
                    return;
                  }
                  setStore({ drawerOpen: false });
                }}
                className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full")}
              >
                Төлбөр рүү
              </Link>
              <Link href="/cart" onClick={() => setStore({ drawerOpen: false })} className="text-center text-xs underline underline-offset-4">
                Сагсыг бүтнээр харах
              </Link>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
