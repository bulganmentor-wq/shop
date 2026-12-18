import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OrderRow } from "@/components/account/order-row";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/guards";
import { listOrders } from "@/server/account";

export const metadata: Metadata = { title: "Миний захиалгууд", robots: { index: false } };

export default function OrdersPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl italic sm:text-4xl">Захиалгууд</h1>
      <Suspense
        fallback={
          <div className="space-y-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-2xl" />
            ))}
          </div>
        }
      >
        <OrdersList />
      </Suspense>
    </div>
  );
}

async function OrdersList() {
  const user = await requireUser("/account/orders");
  const list = await listOrders(user.id);
  if (list.length === 0) {
    return (
      <div className="rounded-2xl bg-card p-10 text-center ring-1 ring-border">
        <p className="text-muted-foreground">Та одоогоор захиалга хийгээгүй байна.</p>
        <Link href="/products" className="mt-4 inline-block rounded-full bg-primary px-6 py-3 text-sm text-primary-foreground">
          Дэлгүүр үзэх
        </Link>
      </div>
    );
  }
  return (
    <section className="rounded-2xl bg-card px-6 py-2 ring-1 ring-border">
      <ul className="divide-y">
        {list.map((o) => (
          <OrderRow key={o.id} order={o} />
        ))}
      </ul>
    </section>
  );
}
