import { eq } from "drizzle-orm";
import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EbarimtPanel } from "@/components/account/ebarimt-panel";
import { PageSkeleton } from "@/components/shop/page-skeleton";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { orderItems } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { DELIVERY, orderNumber } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { SETTLED } from "@/lib/order-state";
import { cn } from "@/lib/utils";
import { receiptStatus } from "@/server/ebarimt";
import { getOrderForUser, parseOrderId } from "@/server/orders";

export const metadata: Metadata = { title: "Захиалга баталгаажлаа", robots: { index: false } };

export default function SuccessPage({ params }: PageProps<"/checkout/success/[orderId]">) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <Suspense fallback={<PageSkeleton />}>
        <SuccessContent params={params} />
      </Suspense>
    </main>
  );
}

/** Trusts only the database: a pending order goes back to the pay page. */
async function SuccessContent({ params }: Pick<PageProps<"/checkout/success/[orderId]">, "params">) {
  const { orderId: raw } = await params;
  const user = await requireUser(`/checkout/success/${raw}`);
  const orderId = parseOrderId(raw);
  const order = orderId ? await getOrderForUser(orderId, user.id) : null;
  if (!order) notFound();
  if (order.status === "pending" || order.status === "cancelled") redirect(`/checkout/pay/${order.id}`);
  const [items, receipt] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    receiptStatus(order.id),
  ]);
  const a = order.shippingAddress;

  return (
    <div className="space-y-10">
      <header className="text-center">
        <CheckCircle2 className="mx-auto size-12 text-caramel" />
        <h1 className="mt-4 text-4xl">Баярлалаа!</h1>
        <p className="mt-2 text-muted-foreground">
          {orderNumber(order.id)} захиалгын төлбөр баталгаажлаа. Баталгааг {order.email} хаяг руу илгээнэ.
        </p>
      </header>

      <section className="rounded-2xl bg-card p-6 ring-1 ring-border">
        <ul className="divide-y">
          {items.map((it) => (
            <li key={it.id} className="flex gap-4 py-3 text-sm">
              <span className="relative h-16 w-13 shrink-0 overflow-hidden rounded-lg bg-muted">
                {it.imageUrl && <Image src={it.imageUrl} alt="" fill sizes="52px" className="object-cover" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block">{it.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[it.options.color, it.options.size].filter(Boolean).join(" · ")} × {it.qty}
                </span>
              </span>
              <span className="tabular-nums">{formatMnt(it.unitPriceMnt * it.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт ({DELIVERY[order.deliveryMethod].label})</dt>
            <dd className="tabular-nums">{order.shippingMnt === 0 ? "Үнэгүй" : formatMnt(order.shippingMnt)}</dd>
          </div>
          <div className="flex justify-between text-base">
            <dt>Нийт төлсөн</dt>
            <dd className="tabular-nums">{formatMnt(order.totalMnt)}</dd>
          </div>
        </dl>
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <div className="rounded-2xl bg-card p-6 text-sm ring-1 ring-border">
          <h2 className="mb-2 font-sans text-sm font-medium">Хүргэлтийн хаяг</h2>
          <p className="text-muted-foreground">
            {a.name}, {a.phone}
            <br />
            {a.district}, {a.khoroo}
            <br />
            {a.detail}
          </p>
        </div>
        {SETTLED.includes(order.status) ? (
          <EbarimtPanel
            orderId={order.id}
            recipient={order.ebarimtType === "org" ? `Байгууллага (РД ${order.ebarimtRegNo})` : "Иргэн"}
            issuedDdtd={receipt?.status === "issued" ? receipt.ddtd : null}
          />
        ) : (
          <div className="rounded-2xl bg-card p-6 text-sm ring-1 ring-border">
            <h2 className="mb-2 font-sans text-sm font-medium">eBarimt</h2>
            <p className="text-muted-foreground">Баримтын мэдээлэл захиалгын дэлгэрэнгүйд харагдана.</p>
          </div>
        )}
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <Link href={`/account/orders/${order.id}`} className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full px-6")}>
          Захиалга харах
        </Link>
        <Link href="/products" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full px-6")}>
          Дэлгүүр үргэлжлүүлэх
        </Link>
      </div>
    </div>
  );
}
