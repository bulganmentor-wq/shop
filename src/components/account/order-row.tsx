import { Package } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { StatusBadge } from "@/components/admin/bits";
import { orderNumber } from "@/lib/constants";
import { formatDateMn, formatMnt } from "@/lib/format";
import type { OrderSummary } from "@/server/account";

/** One order in the account lists. Pending orders link back to the pay page. */
export function OrderRow({ order }: { order: OrderSummary }) {
  const { payable } = order;
  return (
    <li className="flex items-center gap-4 py-4">
      <span className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
        {order.firstItem?.imageUrl ? (
          <Image src={order.firstItem.imageUrl} alt="" fill sizes="64px" className="object-cover" />
        ) : (
          <Package className="size-5 text-muted-foreground" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/account/orders/${order.id}`} className="font-medium hover:underline">
            {orderNumber(order.id)}
          </Link>
          <StatusBadge status={order.status} />
        </div>
        <p className="mt-1 truncate text-sm text-muted-foreground">
          {formatDateMn(order.createdAt)} · {order.itemCount} бараа
          {order.firstItem ? ` · ${order.firstItem.name}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <span className="tabular-nums">{formatMnt(order.totalMnt)}</span>
        {payable ? (
          <Link href={`/checkout/pay/${order.id}`} className="rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground">
            Төлбөр үргэлжлүүлэх
          </Link>
        ) : (
          <Link href={`/account/orders/${order.id}`} className="text-xs text-muted-foreground hover:text-foreground">
            Дэлгэрэнгүй
          </Link>
        )}
      </div>
    </li>
  );
}
