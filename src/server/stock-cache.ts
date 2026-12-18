import "server-only";
import { revalidateTag } from "next/cache";
import { CATALOG_TAG } from "./catalog";

/**
 * Stock or catalog changed outside a server action (route handlers, cron,
 * payment confirmation): mark the storefront catalog stale. Server actions use
 * updateTag instead for read-your-own-writes.
 */
export function stockChanged() {
  try {
    revalidateTag(CATALOG_TAG, "max");
  } catch {
    /* outside a request scope (scripts/tests) */
  }
}
