import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "./auth-schema";

/*
 * Money: whole MNT in `*Mnt integer` columns. Aggregate with sum(...)::bigint.
 * Users live in neon_auth.user (see auth-schema.ts) and are only referenced.
 */

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ─── Enums ──────────────────────────────────────────────────────────────────
export const productStatus = pgEnum("product_status", ["draft", "active", "archived"]);
export const mediaType = pgEnum("media_type", ["image", "video"]);
export const orderStatus = pgEnum("order_status", [
  "pending",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
  "partially_refunded",
]);
export const deliveryMethod = pgEnum("delivery_method", ["standard", "express"]);
export const ebarimtType = pgEnum("ebarimt_type", ["citizen", "org"]);
export const paymentStatus = pgEnum("payment_status", [
  "creating",
  "open",
  "paid",
  "expired",
  "create_failed",
  "amount_mismatch",
  "paid_needs_refund",
]);
export const paymentEventSource = pgEnum("payment_event_source", ["checkout", "callback", "poll", "cron", "admin"]);
export const ebarimtStatus = pgEnum("ebarimt_status", ["issuing", "issued", "unknown", "returned", "failed"]);
export const emailStatus = pgEnum("email_status", ["pending", "sent", "failed", "skipped"]);

export type OrderStatus = (typeof orderStatus.enumValues)[number];
export type PaymentStatus = (typeof paymentStatus.enumValues)[number];

// ─── Catalog ────────────────────────────────────────────────────────────────
export const categories = pgTable("categories", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  position: integer("position").notNull().default(0),
});

export type ProductColor = { name: string; hex: string; image?: string };
export type ProductSpec = [label: string, value: string];

export const products = pgTable(
  "products",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    highlights: text("highlights").array().notNull().default(sql`'{}'::text[]`),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    brand: text("brand").notNull().default("Maison"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    specs: jsonb("specs").$type<ProductSpec[]>().notNull().default([]),
    colors: jsonb("colors").$type<ProductColor[]>().notNull().default([]),
    status: productStatus("status").notNull().default("draft"),
    position: integer("position").notNull().default(0),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2, mode: "number" }).notNull().default(0),
    ratingCount: integer("rating_count").notNull().default(0),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    // 'simple' config: Mongolian text has no stemmer; pg_trgm covers fuzzy matches.
    searchTsv: tsvector("search_tsv").generatedAlwaysAs(
      sql`setweight(to_tsvector('simple'::regconfig, coalesce(name, '')), 'A') || setweight(to_tsvector('simple'::regconfig, coalesce(description, '')), 'B') || setweight(to_tsvector('simple'::regconfig, coalesce(brand, '')), 'C')`,
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("products_search_idx").using("gin", t.searchTsv),
    index("products_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    index("products_category_idx").on(t.categoryId),
    index("products_status_idx").on(t.status),
  ],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull().unique(),
    color: text("color"),
    size: text("size"),
    priceMnt: integer("price_mnt").notNull(),
    compareAtMnt: integer("compare_at_mnt"),
    stock: integer("stock").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(5),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    check("variants_stock_nonneg", sql`${t.stock} >= 0`),
    check("variants_price_pos", sql`${t.priceMnt} > 0`),
    unique("variants_product_color_size").on(t.productId, t.color, t.size).nullsNotDistinct(),
    index("variants_product_idx").on(t.productId),
  ],
);

export const productMedia = pgTable(
  "product_media",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: mediaType("type").notNull().default("image"),
    url: text("url").notNull(),
    alt: text("alt").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("media_product_idx").on(t.productId, t.position)],
);

// ─── Cart & wishlist ────────────────────────────────────────────────────────
export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .unique()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  updatedAt: updatedAt(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull(),
    addedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.variantId] }),
    check("cart_items_qty", sql`${t.qty} > 0 AND ${t.qty} <= 99`),
  ],
);

export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

// ─── Orders ─────────────────────────────────────────────────────────────────
export type ShippingAddress = {
  name: string;
  phone: string;
  district: string;
  khoroo: string;
  detail: string;
};

export const orders = pgTable(
  "orders",
  {
    // Shown as ORD-<id>; starts at 1001.
    id: integer("id").primaryKey().generatedByDefaultAsIdentity({ startWith: 1001 }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    status: orderStatus("status").notNull().default("pending"),
    subtotalMnt: integer("subtotal_mnt").notNull(),
    shippingMnt: integer("shipping_mnt").notNull().default(0),
    // Informational: VAT included in prices (total * 10/110).
    taxMnt: integer("tax_mnt").notNull().default(0),
    discountMnt: integer("discount_mnt").notNull().default(0),
    totalMnt: integer("total_mnt").notNull(),
    refundedMnt: integer("refunded_mnt").notNull().default(0),
    currency: text("currency").notNull().default("mnt"),
    deliveryMethod: deliveryMethod("delivery_method").notNull().default("standard"),
    shippingAddress: jsonb("shipping_address").$type<ShippingAddress>().notNull(),
    paymentMethod: text("payment_method").notNull().default("qpay"),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    cartHash: text("cart_hash"),
    holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
    ebarimtType: ebarimtType("ebarimt_type").notNull().default("citizen"),
    ebarimtRegNo: text("ebarimt_reg_no"),
    ebarimtConsumerNo: text("ebarimt_consumer_no"),
    isSeed: boolean("is_seed").notNull().default(false),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("orders_total", sql`${t.totalMnt} = ${t.subtotalMnt} + ${t.shippingMnt} - ${t.discountMnt}`),
    check("orders_refund_le_total", sql`${t.refundedMnt} >= 0 AND ${t.refundedMnt} <= ${t.totalMnt}`),
    check("orders_reg_no", sql`${t.ebarimtRegNo} IS NULL OR ${t.ebarimtRegNo} ~ '^[0-9]{7}$'`),
    check("orders_consumer_no", sql`${t.ebarimtConsumerNo} IS NULL OR ${t.ebarimtConsumerNo} ~ '^[0-9]{8}$'`),
    // One live pending order per user+cart: concurrent checkouts collapse onto it.
    uniqueIndex("orders_pending_cart_uq")
      .on(t.userId, t.cartHash)
      .where(sql`${t.status} = 'pending'`),
    index("orders_user_idx").on(t.userId, t.createdAt),
    index("orders_status_idx").on(t.status, t.createdAt),
  ],
);

export type OrderItemOptions = { color?: string | null; size?: string | null };

export const orderItems = pgTable(
  "order_items",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    // Snapshot: product edits never rewrite history.
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    productSlug: text("product_slug"),
    name: text("name").notNull(),
    sku: text("sku").notNull(),
    options: jsonb("options").$type<OrderItemOptions>().notNull().default({}),
    imageUrl: text("image_url"),
    unitPriceMnt: integer("unit_price_mnt").notNull(),
    qty: integer("qty").notNull(),
    restockedQty: integer("restocked_qty").notNull().default(0),
  },
  (t) => [
    check("order_items_qty", sql`${t.qty} > 0`),
    check("order_items_restocked", sql`${t.restockedQty} >= 0 AND ${t.restockedQty} <= ${t.qty}`),
    index("order_items_order_idx").on(t.orderId),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatus("status"),
    type: text("type").notNull(),
    note: text("note"),
    // 'system' | 'customer' | 'verify' | 'admin:<uuid>'
    actor: text("actor").notNull().default("system"),
    createdAt: createdAt(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.createdAt)],
);

// ─── Payments (Verify.MN QPay) ─────────────────────────────────────────────
export type QPayUrl = { name: string; logo: string; link: string };

export const payments = pgTable(
  "payments",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    invoiceId: text("invoice_id").unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    amountMnt: integer("amount_mnt").notNull(),
    status: paymentStatus("status").notNull().default("creating"),
    qrText: text("qr_text"),
    qrImage: text("qr_image"),
    urls: jsonb("urls").$type<QPayUrl[]>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("payments_amount", sql`${t.amountMnt} >= 100 AND ${t.amountMnt} <= 100000000`),
    // At most one live invoice per order.
    uniqueIndex("payments_one_live_per_order")
      .on(t.orderId)
      .where(sql`${t.status} IN ('creating', 'open')`),
    index("payments_status_idx").on(t.status),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    paymentId: integer("payment_id").references(() => payments.id, { onDelete: "set null" }),
    orderId: integer("order_id"),
    invoiceId: text("invoice_id"),
    source: paymentEventSource("source").notNull(),
    type: text("type").notNull(),
    error: text("error"),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_events_invoice_idx").on(t.invoiceId), index("payment_events_time_idx").on(t.processedAt)],
);

export type RefundRestockLine = { orderItemId: number; qty: number };

export const refunds = pgTable(
  "refunds",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    amountMnt: integer("amount_mnt").notNull(),
    reason: text("reason").notNull(),
    method: text("method").notNull().default("bank_transfer"),
    bankReference: text("bank_reference").notNull().unique(),
    restock: jsonb("restock").$type<RefundRestockLine[]>().notNull().default([]),
    // Admin user id; no FK so the record survives account deletion.
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("refunds_amount_pos", sql`${t.amountMnt} > 0`), index("refunds_order_idx").on(t.orderId)],
);

/**
 * eBarimt receipts. lottery / qrData are deliberately NOT stored: Verify.MN docs
 * forbid keeping them; they are shown to the shopper once, in the issuing request.
 */
export const ebarimtReceipts = pgTable(
  "ebarimt_receipts",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    ddtd: text("ddtd").unique(),
    status: ebarimtStatus("status").notNull().default("issuing"),
    receiptType: ebarimtType("receipt_type").notNull().default("citizen"),
    amountMnt: integer("amount_mnt").notNull(),
    vatMnt: numeric("vat_mnt", { precision: 14, scale: 2, mode: "number" }),
    attempts: integer("attempts").notNull().default(0),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    shownAt: timestamp("shown_at", { withTimezone: true }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("ebarimt_one_active_per_order")
      .on(t.orderId)
      .where(sql`${t.status} IN ('issuing', 'issued', 'unknown')`),
    index("ebarimt_status_idx").on(t.status),
  ],
);

// ─── Reviews, AI, ops ───────────────────────────────────────────────────────
export const reviews = pgTable(
  "reviews",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => authUsers.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    rating: integer("rating").notNull(),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("reviews_rating", sql`${t.rating} BETWEEN 1 AND 5`),
    unique("reviews_user_product").on(t.userId, t.productId),
    index("reviews_product_idx").on(t.productId, t.createdAt),
  ],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    visitorId: text("visitor_id").notNull(),
    feature: text("feature").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.visitorId, t.feature, t.day] })],
);

/** Fixed-window rate limits (payment creation, status polling). */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/** Outbound email log: makes sends idempotent and lets cron retry failures. */
export const emails = pgTable(
  "emails",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    // e.g. 'order.confirmation', 'order.shipped', 'admin.payment_alert'
    type: text("type").notNull(),
    // Uniqueness key, e.g. 'order.confirmation:1042'
    dedupeKey: text("dedupe_key").notNull().unique(),
    to: text("to").notNull(),
    status: emailStatus("status").notNull().default("pending"),
    providerId: text("provider_id"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    // Lease / backoff: a sender claims a row by pushing this forward; retries wait until it passes.
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    createdAt: createdAt(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("emails_status_idx").on(t.status)],
);
