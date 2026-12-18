import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";
import { orderNumber } from "@/lib/constants";
import { getOrderForUser, parseOrderId } from "@/server/orders";

export const metadata: Metadata = { title: "Захиалга", robots: { index: false } };

// Phase 2 shell: proves ownership checks. Full order detail arrives in phase 5–7.
export default async function OrderPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/account/orders/${id}`);
  const orderId = parseOrderId(id);
  const order = orderId ? await getOrderForUser(orderId, user.id) : null;
  if (!order) notFound();
  return (
    <main className="mx-auto w-full max-w-7xl px-6 py-12">
      <h1 className="text-3xl italic">{orderNumber(order.id)}</h1>
    </main>
  );
}
