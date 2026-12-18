import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shop/page-skeleton";
import { PayPanel } from "@/components/shop/pay-panel";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { requireUser } from "@/lib/auth/guards";
import { orderNumber } from "@/lib/constants";
import { isMockMode } from "@/lib/verifymn";
import { getOrderForUser, parseOrderId } from "@/server/orders";

export const metadata: Metadata = { title: "Төлбөр төлөх", robots: { index: false } };

export default function PayPage({ params }: PageProps<"/checkout/pay/[orderId]">) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="mb-8 text-4xl">QPay-ээр төлөх</h1>
      <Suspense fallback={<PageSkeleton />}>
        <PayContent params={params} />
      </Suspense>
    </main>
  );
}

async function PayContent({ params }: Pick<PageProps<"/checkout/pay/[orderId]">, "params">) {
  const { orderId: raw } = await params;
  const user = await requireUser(`/checkout/pay/${raw}`);
  const orderId = parseOrderId(raw);
  const order = orderId ? await getOrderForUser(orderId, user.id) : null;
  if (!order) notFound();
  if (order.status === "paid" || order.status === "processing" || order.status === "shipped" || order.status === "delivered") {
    redirect(`/checkout/success/${order.id}`);
  }
  const [p] = await db.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.id)).limit(1);
  return (
    <PayPanel
      orderId={order.id}
      orderNo={orderNumber(order.id)}
      totalMnt={order.totalMnt}
      qrImage={p?.qrImage ?? null}
      urls={p?.urls ?? []}
      mock={isMockMode() && process.env.VERCEL_ENV !== "production"}
      initial={{ orderStatus: order.status, paymentStatus: p?.status ?? null, holdExpiresAt: order.holdExpiresAt?.toISOString() ?? null }}
    />
  );
}
