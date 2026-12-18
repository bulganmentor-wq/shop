import type { OrderStatus } from "@/db/schema";

/**
 * Order state machine.
 *
 *   pending ──markPaid──▶ paid ─▶ processing ─▶ shipped ─▶ delivered
 *      │                    └─────────┴────────────┴──▶ refunded | partially_refunded  (refund action only)
 *      └─ hold expiry / customer / admin ──▶ cancelled ──(markPaid, late payment with stock)──▶ paid
 *
 * `paid` is set ONLY by server-side payment confirmation (markPaid), and
 * `refunded` / `partially_refunded` ONLY by the refund action. Admins can move
 * an order along the fulfilment path and cancel an unpaid one; nothing else.
 */
export const ADMIN_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["cancelled"],
  paid: ["processing", "shipped"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
  refunded: [],
  // A partly refunded order may still have goods to deliver.
  partially_refunded: ["processing", "shipped", "delivered"],
};

export function canAdminTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ADMIN_TRANSITIONS[from].includes(to);
}

/** Statuses in which money was received and a refund can be recorded. */
export const REFUNDABLE: readonly OrderStatus[] = ["paid", "processing", "shipped", "delivered", "partially_refunded"];

/** Paid and not fully refunded: counts as revenue, needs an eBarimt receipt. */
export const SETTLED: readonly OrderStatus[] = ["paid", "processing", "shipped", "delivered", "partially_refunded"];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Төлбөр хүлээгдэж буй",
  paid: "Төлөгдсөн",
  processing: "Бэлтгэж буй",
  shipped: "Илгээсэн",
  delivered: "Хүргэгдсэн",
  cancelled: "Цуцлагдсан",
  refunded: "Буцаагдсан",
  partially_refunded: "Хэсэгчлэн буцаасан",
};

/** Admin orders tabs. */
export const ORDER_TABS = {
  all: { label: "Бүгд", statuses: null },
  unfulfilled: { label: "Илгээгээгүй", statuses: ["paid", "processing"] },
  shipped: { label: "Илгээсэн", statuses: ["shipped"] },
  delivered: { label: "Хүргэгдсэн", statuses: ["delivered"] },
  refunded: { label: "Буцаасан", statuses: ["refunded", "partially_refunded"] },
  cancelled: { label: "Цуцалсан", statuses: ["cancelled"] },
  pending: { label: "Төлөгдөөгүй", statuses: ["pending"] },
} as const satisfies Record<string, { label: string; statuses: readonly OrderStatus[] | null }>;
export type OrderTab = keyof typeof ORDER_TABS;
