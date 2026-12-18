import { formatMnt } from "@/lib/format";
import { GIFT_UNDER_MNT } from "@/lib/constants";

export const MAIN_NAV = [
  { href: "/products", label: "Бүх бараа" },
  { href: "/products?new=1", label: "Шинэ" },
  { href: `/products?under=${GIFT_UNDER_MNT}`, label: `${formatMnt(GIFT_UNDER_MNT)}-өөс доош бэлэг` },
  { href: "/compare", label: "Харьцуулах" },
] as const;

export const POPULAR_SEARCHES = ["ноосон цамц", "ваар", "чийдэн", "нөмрөг", "ноолуур", "бэлэг"];
