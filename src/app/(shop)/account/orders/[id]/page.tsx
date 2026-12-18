import { Check, Circle } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EbarimtPanel } from "@/components/account/ebarimt-panel";
import { ReviewButton } from "@/components/account/review-dialog";
import { StatusBadge } from "@/components/admin/bits";
import { Skeleton } from "@/components/ui/skeleton";
import type { OrderStatus } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { DELIVERY, REFUND_DAYS, orderNumber } from "@/lib/constants";
import { formatDateMn, formatDateTime, formatMnt } from "@/lib/format";
import { SETTLED } from "@/lib/order-state";
import { cn } from "@/lib/utils";
import { orderDetail } from "@/server/account";
import { receiptStatus } from "@/server/ebarimt";
import { parseOrderId } from "@/server/orders";
import { myReviews, type MyReview } from "@/server/reviews";

export const metadata: Metadata = { title: "Захиалга", robots: { index: false } };

export default function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <OrderContent params={params} />
    </Suspense>
  );
}

const STEPS = [
  { status: "paid", label: "Төлөгдсөн" },
  { status: "processing", label: "Бэлтгэж буй" },
  { status: "shipped", label: "Илгээсэн" },
  { status: "delivered", label: "Хүргэгдсэн" },
] as const satisfies readonly { status: OrderStatus; label: string }[];

/** How far along the fulfilment path the order is (refund statuses keep their last step). */
function reachedIndex(status: OrderStatus, stepAt: Partial<Record<OrderStatus, Date>>): number {
  const direct = STEPS.findIndex((s) => s.status === status);
  if (direct >= 0) return direct;
  let last = -1;
  STEPS.forEach((s, i) => {
    if (stepAt[s.status]) last = i;
  });
  return last;
}

async function OrderContent({ params }: Pick<PageProps<"/account/orders/[id]">, "params">) {
  const { id } = await params;
  const user = await requireUser(`/account/orders/${id}`);
  const orderId = parseOrderId(id);
  const detail = orderId ? await orderDetail(orderId, user.id) : null;
  if (!detail) notFound();
  const { order, items, stepAt, payable } = detail;

  const delivered = order.status === "delivered";
  const productIds = items.map((i) => i.productId).filter((p): p is number => p !== null);
  const [mine, receipt] = await Promise.all([
    delivered ? myReviews(user.id, productIds) : Promise.resolve<Record<number, MyReview>>({}),
    SETTLED.includes(order.status) ? receiptStatus(order.id) : Promise.resolve(null),
  ]);
  const reached = reachedIndex(order.status, stepAt);
  const a = order.shippingAddress;

  return (
    <div className="space-y-6">
      <nav className="text-xs text-muted-foreground">
        <Link href="/account/orders" className="hover:text-foreground">
          Захиалгууд
        </Link>
        <span className="mx-2">/</span>
        {orderNumber(order.id)}
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl italic sm:text-4xl">{orderNumber(order.id)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{formatDateMn(order.createdAt)}</p>
        </div>
        <StatusBadge status={order.status} />
      </header>

      {payable && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted p-5 text-sm">
          <p>Энэ захиалгын төлбөр хүлээгдэж байна. Хугацаа нь {formatDateTime(order.holdExpiresAt)}-д дуусна.</p>
          <Link href={`/checkout/pay/${order.id}`} className="rounded-full bg-primary px-4 py-2 text-primary-foreground">
            Төлбөр үргэлжлүүлэх
          </Link>
        </div>
      )}
      {order.status === "cancelled" && (
        <p className="rounded-2xl bg-muted p-5 text-sm text-muted-foreground">
          Энэ захиалга цуцлагдсан{stepAt.cancelled ? ` (${formatDateTime(stepAt.cancelled)})` : ""}. Төлбөр төлсөн бол бид тантай холбогдож буцаалт хийнэ.
        </p>
      )}
      {(order.status === "refunded" || order.status === "partially_refunded") && (
        <p className="rounded-2xl bg-muted p-5 text-sm">
          {formatMnt(order.refundedMnt)} буцаан шилжүүлсэн{order.status === "partially_refunded" ? ` (нийт ${formatMnt(order.totalMnt)}-өөс)` : ""}.
        </p>
      )}

      {/* Timeline */}
      {order.status !== "pending" && order.status !== "cancelled" && (
        <section className="rounded-2xl bg-card p-6 ring-1 ring-border">
          <h2 className="sr-only">Захиалгын явц</h2>
          <ol className="grid gap-4 sm:grid-cols-4">
            {STEPS.map((s, i) => {
              const done = i <= reached;
              return (
                <li key={s.status} className="flex gap-3 sm:flex-col sm:gap-2">
                  <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                    {done ? <Check className="size-4" /> : <Circle className="size-2.5" />}
                  </span>
                  <div className="text-sm">
                    <p className={done ? "font-medium" : "text-muted-foreground"}>{s.label}</p>
                    {stepAt[s.status] && <p className="text-xs text-muted-foreground">{formatDateTime(stepAt[s.status])}</p>}
                    {s.status === "shipped" && done && (order.carrier || order.trackingNumber) && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {order.carrier}
                        {order.trackingNumber ? ` · ${order.trackingNumber}` : ""}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Items */}
      <section className="rounded-2xl bg-card p-6 ring-1 ring-border">
        <h2 className="mb-2 font-sans text-sm font-medium">Бараа</h2>
        {delivered && <p className="mb-2 text-sm text-muted-foreground">Худалдан авсан бараандаа сэтгэгдэл үлдээгээрэй.</p>}
        <ul className="divide-y">
          {items.map((it) => (
            <li key={it.id} className="flex flex-wrap items-center gap-4 py-4">
              <span className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                {it.imageUrl && <Image src={it.imageUrl} alt="" fill sizes="64px" className="object-cover" />}
              </span>
              <div className="min-w-0 flex-1 text-sm">
                {it.productSlug ? (
                  <Link href={`/products/${it.productSlug}`} className="hover:underline">
                    {it.name}
                  </Link>
                ) : (
                  <span>{it.name}</span>
                )}
                <p className="text-xs text-muted-foreground">
                  {[it.options.color, it.options.size].filter(Boolean).join(" · ")}
                  {it.options.color || it.options.size ? " · " : ""}
                  {formatMnt(it.unitPriceMnt)} × {it.qty}
                </p>
              </div>
              <span className="text-sm tabular-nums">{formatMnt(it.unitPriceMnt * it.qty)}</span>
              {delivered && it.productId !== null && (
                <div className="w-full sm:w-auto">
                  <ReviewButton productId={it.productId} productName={it.name} existing={mine[it.productId]} />
                </div>
              )}
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1.5 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Барааны дүн</dt>
            <dd className="tabular-nums">{formatMnt(order.subtotalMnt)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт ({DELIVERY[order.deliveryMethod].label})</dt>
            <dd className="tabular-nums">{order.shippingMnt === 0 ? "Үнэгүй" : formatMnt(order.shippingMnt)}</dd>
          </div>
          <div className="flex justify-between text-base">
            <dt>Нийт</dt>
            <dd className="tabular-nums">{formatMnt(order.totalMnt)}</dd>
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <dt>Үүнд НӨАТ</dt>
            <dd className="tabular-nums">{formatMnt(order.taxMnt)}</dd>
          </div>
        </dl>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl bg-card p-6 text-sm ring-1 ring-border">
          <h2 className="mb-2 font-sans text-sm font-medium">Хүргэлтийн хаяг</h2>
          <p className="text-muted-foreground">
            {a.name}, {a.phone}
            <br />
            {a.district}, {a.khoroo}
            <br />
            {a.detail}
          </p>
        </section>
        {SETTLED.includes(order.status) ? (
          <EbarimtPanel
            orderId={order.id}
            recipient={order.ebarimtType === "org" ? `Байгууллага (РД ${order.ebarimtRegNo})` : "Иргэн"}
            issuedDdtd={receipt?.status === "issued" ? receipt.ddtd : null}
          />
        ) : (
          <section className="rounded-2xl bg-card p-6 text-sm ring-1 ring-border">
            <h2 className="mb-2 font-sans text-sm font-medium">eBarimt</h2>
            <p className="text-muted-foreground">Төлбөр баталгаажсаны дараа баримт гарна.</p>
          </section>
        )}
      </div>

      <section className="rounded-2xl bg-muted p-6 text-sm">
        <h2 className="mb-2 font-sans text-sm font-medium">Тусламж хэрэгтэй юу?</h2>
        <p className="text-muted-foreground">
          Хүлээн авснаас хойш {REFUND_DAYS} хоногийн дотор буцаах хүсэлт гаргаж болно. Бидэнтэй холбогдохдоо захиалгын дугаар{" "}
          <span className="font-medium text-foreground">{orderNumber(order.id)}</span>-ээ дурдаарай.{" "}
          <Link href="/legal/shipping-returns" className="underline">
            Хүргэлт ба буцаалтын нөхцөл
          </Link>
        </p>
      </section>
    </div>
  );
}

function OrderSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}
