import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckoutForm } from "@/components/shop/checkout-form";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { FREE_SHIPPING_THRESHOLD_MNT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { getCart } from "@/server/cart";

export const metadata: Metadata = { title: "Захиалга баталгаажуулах", robots: { index: false } };

export default async function CheckoutPage() {
  const user = await requireUser("/checkout");
  const [cart, [last]] = await Promise.all([
    getCart(),
    db.select({ address: orders.shippingAddress }).from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.createdAt)).limit(1),
  ]);
  const a = last?.address;
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-10 text-4xl">Захиалга баталгаажуулах</h1>
      {cart.lines.length === 0 ? (
        <div className="rounded-2xl border border-dashed px-6 py-20 text-center">
          <p className="font-serif text-2xl">Сагс хоосон байна</p>
          <Link href="/products" className={cn(buttonVariants({ variant: "outline" }), "mt-6 rounded-full")}>
            Дэлгүүр үзэх
          </Link>
        </div>
      ) : (
        <CheckoutForm
          cart={cart}
          email={user.email}
          freeThreshold={FREE_SHIPPING_THRESHOLD_MNT}
          defaults={{ name: a?.name ?? user.name ?? "", phone: a?.phone ?? "", district: a?.district ?? "", khoroo: a?.khoroo ?? "", detail: a?.detail ?? "" }}
        />
      )}
    </main>
  );
}
