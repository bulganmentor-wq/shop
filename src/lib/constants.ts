/** Store-wide constants. Money is always whole MNT (₮). */
export const STORE_NAME = "Maison";
export const STORE_TAGLINE = "Гэрт зориулсан эд зүйлс";

export const CURRENCY = "mnt";

export const DELIVERY = {
  standard: { label: "Стандарт хүргэлт", priceMnt: 5_000, eta: "2–3 хоног" },
  express: { label: "Шуурхай хүргэлт", priceMnt: 10_000, eta: "24 цаг" },
} as const;
export type DeliveryMethod = keyof typeof DELIVERY;

export const FREE_SHIPPING_THRESHOLD_MNT = 200_000;
export const GIFT_UNDER_MNT = 100_000;

/** Ulaanbaatar only (v1). */
export const UB_DISTRICTS = [
  "Багануур",
  "Багахангай",
  "Баянгол",
  "Баянзүрх",
  "Налайх",
  "Сонгинохайрхан",
  "Сүхбаатар",
  "Хан-Уул",
  "Чингэлтэй",
] as const;

/** Verify.MN QPay amount limits. */
export const MIN_ORDER_MNT = 100;
export const MAX_ORDER_MNT = 100_000_000;

export const HOLD_MINUTES = 30;
export const LATE_PAYMENT_WATCH_HOURS = 24;
export const REFUND_DAYS = 7;
export const VAT_RATE = 0.1;
/** QPay 2% plan: 2% fee, 0.6% of it returns to the Verify.MN balance. */
export const QPAY_FEE_RATE = 0.02;
export const VERIFY_REVENUE_RATE = 0.006;
/** Shown on the pay page: the receiver name in the payer's bank app. */
export const QPAY_RECEIVER_NAME = "БАТУ МАЙНД";

export const PRODUCTS_PER_PAGE = 9;
export const MAX_LINE_QTY = 99;

export const OPENAI_MODEL = "gpt-6.2-sol";
export const AI_DAILY_LIMIT = 3;
export const AI_MAX_MESSAGES = 20;
export const AI_MAX_MESSAGE_CHARS = 2000;

export const orderNumber = (id: number) => `ORD-${id}`;
