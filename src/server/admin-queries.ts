import "server-only";
import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { authUsers } from "@/db/auth-schema";
import { rowsOf } from "@/db/rows";
import {
  categories,
  ebarimtReceipts,
  emails,
  orderEvents,
  orderItems,
  orders,
  paymentEvents,
  payments,
  productMedia,
  products,
  productVariants,
  refunds,
} from "@/db/schema";
import { ORDER_TABS, type OrderTab } from "@/lib/order-state";

/** Read models for the admin area. Callers must have passed requireAdmin(). */

const num = (v: unknown) => Number(v ?? 0);
const SETTLED_SQL = sql`('paid', 'processing', 'shipped', 'delivered', 'partially_refunded', 'refunded')`;

// ─── Dashboard ──────────────────────────────────────────────────────────────
export type Kpi = { value: number; prev: number };
export type Dashboard = {
  revenue: Kpi;
  orders: Kpi;
  aov: Kpi;
  lowStock: number;
  series: { day: string; revenue: number; orders: number }[];
  top: { productId: number | null; name: string; qty: number; revenue: number }[];
  recent: { id: number; email: string; name: string; status: (typeof orders.$inferSelect)["status"]; totalMnt: number; createdAt: Date }[];
  lowStockItems: { variantId: number; productId: number; name: string; sku: string; color: string | null; size: string | null; stock: number; threshold: number }[];
  problems: Problem[];
};
export type Problem = { kind: string; label: string; orderId: number | null; at: string; detail: string | null };

export async function getDashboard(): Promise<Dashboard> {
  const [k] = rowsOf(
    await db.execute(sql`
      SELECT
        coalesce(sum(total_mnt - refunded_mnt) FILTER (WHERE paid_at >= now() - interval '30 days'), 0)::bigint AS rev,
        count(*) FILTER (WHERE paid_at >= now() - interval '30 days')::int AS n,
        coalesce(sum(total_mnt - refunded_mnt) FILTER (WHERE paid_at < now() - interval '30 days'), 0)::bigint AS prev_rev,
        count(*) FILTER (WHERE paid_at < now() - interval '30 days')::int AS prev_n
      FROM orders
      WHERE paid_at >= now() - interval '60 days' AND status IN ${SETTLED_SQL}`),
  );
  const rev = num(k?.rev), n = num(k?.n), prevRev = num(k?.prev_rev), prevN = num(k?.prev_n);

  const series = rowsOf(
    await db.execute(sql`
      WITH days AS (
        SELECT generate_series((now() AT TIME ZONE 'Asia/Ulaanbaatar')::date - 89, (now() AT TIME ZONE 'Asia/Ulaanbaatar')::date, interval '1 day')::date AS day
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
        coalesce(sum(o.total_mnt - o.refunded_mnt), 0)::bigint AS revenue, count(o.id)::int AS orders
      FROM days d
      LEFT JOIN orders o ON (o.paid_at AT TIME ZONE 'Asia/Ulaanbaatar')::date = d.day AND o.status IN ${SETTLED_SQL}
      GROUP BY d.day ORDER BY d.day`),
  ).map((r) => ({ day: String(r.day), revenue: num(r.revenue), orders: num(r.orders) }));

  const top = rowsOf(
    await db.execute(sql`
      SELECT oi.product_id, min(oi.name) AS name, sum(oi.qty)::int AS qty, sum(oi.qty::bigint * oi.unit_price_mnt)::bigint AS revenue
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.paid_at >= now() - interval '30 days' AND o.status IN ${SETTLED_SQL}
      GROUP BY oi.product_id ORDER BY revenue DESC LIMIT 5`),
  ).map((r) => ({ productId: r.product_id == null ? null : num(r.product_id), name: String(r.name), qty: num(r.qty), revenue: num(r.revenue) }));

  const recent = await db
    .select({ id: orders.id, email: orders.email, address: orders.shippingAddress, status: orders.status, totalMnt: orders.totalMnt, createdAt: orders.createdAt })
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .limit(6);

  const lowStockWhere = and(eq(products.status, "active"), sql`${productVariants.stock} <= ${productVariants.lowStockThreshold}`);
  const lowStockItems = await db
    .select({
      variantId: productVariants.id,
      productId: products.id,
      name: products.name,
      sku: productVariants.sku,
      color: productVariants.color,
      size: productVariants.size,
      stock: productVariants.stock,
      threshold: productVariants.lowStockThreshold,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(lowStockWhere)
    .orderBy(asc(productVariants.stock))
    .limit(8);
  const [{ lowStock }] = await db
    .select({ lowStock: sql<number>`count(*)::int` })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(lowStockWhere);

  return {
    revenue: { value: rev, prev: prevRev },
    orders: { value: n, prev: prevN },
    aov: { value: n ? Math.round(rev / n) : 0, prev: prevN ? Math.round(prevRev / prevN) : 0 },
    lowStock: num(lowStock),
    series,
    top,
    recent: recent.map((r) => ({ ...r, name: r.address?.name ?? "" })),
    lowStockItems,
    problems: await getPaymentProblems(),
  };
}

const PROBLEM_LABELS: Record<string, string> = {
  paid_needs_refund: "Хожуу төлбөр — нөөцгүй, мөнгийг буцаах",
  amount_mismatch: "Төлсөн дүн зөрсөн",
  create_failed: "Нэхэмжлэх үүсгэж чадсангүй",
  ebarimt_failed: "eBarimt баримт гарсангүй",
  ebarimt_unknown: "eBarimt хариу тодорхойгүй (дахин оролдож байна)",
  event_error: "Төлбөрийн алдаа",
};

/** Callback / reconcile / receipt problems that need a human, newest first. */
export async function getPaymentProblems(limit = 12): Promise<Problem[]> {
  const r = rowsOf(
    await db.execute(sql`
      (SELECT p.status::text AS kind, p.order_id, p.updated_at AS at, p.error AS detail FROM payments p
        WHERE (p.status = 'paid_needs_refund' AND p.error IS DISTINCT FROM 'refunded')
           OR p.status = 'amount_mismatch'
           OR (p.status = 'create_failed' AND p.updated_at > now() - interval '7 days'))
      UNION ALL
      (SELECT 'ebarimt_' || e.status::text, e.order_id, e.created_at, e.error FROM ebarimt_receipts e
        WHERE e.status IN ('failed', 'unknown') AND e.created_at > now() - interval '14 days'
          AND NOT EXISTS (SELECT 1 FROM ebarimt_receipts x WHERE x.order_id = e.order_id AND x.id > e.id))
      UNION ALL
      (SELECT 'event_error', pe.order_id, pe.processed_at, pe.source::text || ': ' || pe.type || ' · ' || pe.error FROM payment_events pe
        WHERE pe.error IS NOT NULL AND pe.processed_at > now() - interval '3 days')
      ORDER BY at DESC LIMIT ${limit}`),
  );
  return r.map((x) => ({
    kind: String(x.kind),
    label: PROBLEM_LABELS[String(x.kind)] ?? String(x.kind),
    orderId: x.order_id == null ? null : num(x.order_id),
    at: new Date(String(x.at)).toISOString(),
    detail: (x.detail as string | null) ?? null,
  }));
}

// ─── Orders ─────────────────────────────────────────────────────────────────
export const ADMIN_PAGE_SIZE = 25;

export async function listOrders(opts: { tab: OrderTab; q: string; page: number }) {
  const where: SQL[] = [];
  const statuses = ORDER_TABS[opts.tab].statuses;
  if (statuses) where.push(inArray(orders.status, [...statuses]));
  const q = opts.q.trim();
  if (q) {
    const id = /^(?:ORD-)?(\d{1,9})$/i.exec(q);
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(
      or(
        id ? eq(orders.id, Number(id[1])) : sql`false`,
        ilike(orders.email, like),
        ilike(orders.phone, like),
        sql`${orders.shippingAddress}->>'name' ILIKE ${like}`,
      )!,
    );
  }
  const cond = where.length ? and(...where) : undefined;
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(orders).where(cond);
  const list = await db
    .select({
      id: orders.id,
      email: orders.email,
      phone: orders.phone,
      address: orders.shippingAddress,
      status: orders.status,
      totalMnt: orders.totalMnt,
      refundedMnt: orders.refundedMnt,
      deliveryMethod: orders.deliveryMethod,
      createdAt: orders.createdAt,
      items: sql<number>`(SELECT coalesce(sum(qty), 0)::int FROM order_items WHERE order_id = ${orders.id})`,
    })
    .from(orders)
    .where(cond)
    .orderBy(desc(orders.createdAt))
    .limit(ADMIN_PAGE_SIZE)
    .offset((Math.max(1, opts.page) - 1) * ADMIN_PAGE_SIZE);
  return { list, total: num(total) };
}

export async function getAdminOrder(orderId: number) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) return null;
  const [items, pays, pEvents, events, refundList, receipts, mails, customer] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id)),
    db
      .select({ id: payments.id, invoiceId: payments.invoiceId, status: payments.status, amountMnt: payments.amountMnt, paidAt: payments.paidAt, expiresAt: payments.expiresAt, error: payments.error, createdAt: payments.createdAt })
      .from(payments)
      .where(eq(payments.orderId, orderId))
      .orderBy(desc(payments.id)),
    db.select().from(paymentEvents).where(eq(paymentEvents.orderId, orderId)).orderBy(desc(paymentEvents.processedAt)).limit(30),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(desc(orderEvents.createdAt)),
    db.select().from(refunds).where(eq(refunds.orderId, orderId)).orderBy(desc(refunds.createdAt)),
    db
      .select({ id: ebarimtReceipts.id, status: ebarimtReceipts.status, ddtd: ebarimtReceipts.ddtd, amountMnt: ebarimtReceipts.amountMnt, vatMnt: ebarimtReceipts.vatMnt, receiptType: ebarimtReceipts.receiptType, issuedAt: ebarimtReceipts.issuedAt, shownAt: ebarimtReceipts.shownAt, error: ebarimtReceipts.error, createdAt: ebarimtReceipts.createdAt })
      .from(ebarimtReceipts)
      .where(eq(ebarimtReceipts.orderId, orderId))
      .orderBy(desc(ebarimtReceipts.id)),
    db
      .select({ id: emails.id, type: emails.type, status: emails.status, to: emails.to, createdAt: emails.createdAt, sentAt: emails.sentAt, error: emails.error })
      .from(emails)
      .where(eq(emails.orderId, orderId))
      .orderBy(desc(emails.createdAt)),
    order.userId ? db.select({ name: authUsers.name, email: authUsers.email }).from(authUsers).where(eq(authUsers.id, order.userId)).limit(1) : Promise.resolve([]),
  ]);

  // Names for "admin:<uuid>" actors in the activity log.
  const adminIds = [...new Set([...events.map((e) => e.actor), ...refundList.map((r) => `admin:${r.createdBy}`)].filter((a) => a.startsWith("admin:")).map((a) => a.slice(6)))];
  const admins = adminIds.length
    ? await db.select({ id: authUsers.id, name: authUsers.name, email: authUsers.email }).from(authUsers).where(inArray(authUsers.id, adminIds))
    : [];
  const actorNames = Object.fromEntries(admins.map((a) => [`admin:${a.id}`, a.name || a.email]));

  return { order, items, payments: pays, paymentEvents: pEvents, events, refunds: refundList, receipts, emails: mails, customer: customer[0] ?? null, actorNames };
}
export type AdminOrder = NonNullable<Awaited<ReturnType<typeof getAdminOrder>>>;

// ─── Products ───────────────────────────────────────────────────────────────
export async function listAdminProducts(opts: { q: string; status: string }) {
  const where: SQL[] = [];
  if (opts.status === "draft" || opts.status === "active" || opts.status === "archived") where.push(eq(products.status, opts.status));
  else where.push(sql`${products.status} <> 'archived'`);
  const q = opts.q.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(products.name, like), ilike(products.slug, like), sql`EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = ${products.id} AND v.sku ILIKE ${like})`)!);
  }
  return db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      status: products.status,
      category: categories.name,
      updatedAt: products.updatedAt,
      image: sql<string | null>`(SELECT url FROM product_media m WHERE m.product_id = ${products.id} AND m.type = 'image' ORDER BY position LIMIT 1)`,
      variants: sql<number>`(SELECT count(*)::int FROM product_variants v WHERE v.product_id = ${products.id})`,
      stock: sql<number>`(SELECT coalesce(sum(stock), 0)::int FROM product_variants v WHERE v.product_id = ${products.id})`,
      minPrice: sql<number | null>`(SELECT min(price_mnt) FROM product_variants v WHERE v.product_id = ${products.id})`,
      maxPrice: sql<number | null>`(SELECT max(price_mnt) FROM product_variants v WHERE v.product_id = ${products.id})`,
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(and(...where))
    .orderBy(asc(products.position), asc(products.id));
}

export async function getProductForEdit(id: number) {
  const [p] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!p) return null;
  const [variants, media] = await Promise.all([
    db.select().from(productVariants).where(eq(productVariants.productId, id)).orderBy(asc(productVariants.position), asc(productVariants.id)),
    db.select().from(productMedia).where(eq(productMedia.productId, id)).orderBy(asc(productMedia.position)),
  ]);
  return { product: p, variants, media };
}

export async function listCategoriesForAdmin() {
  return db.select({ id: categories.id, name: categories.name, slug: categories.slug }).from(categories).orderBy(asc(categories.position));
}

// ─── Inventory ──────────────────────────────────────────────────────────────
export async function listInventory(opts: { q: string; lowOnly: boolean }) {
  const where: SQL[] = [sql`${products.status} <> 'archived'`];
  if (opts.lowOnly) where.push(sql`${productVariants.stock} <= ${productVariants.lowStockThreshold}`);
  const q = opts.q.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(products.name, like), ilike(productVariants.sku, like))!);
  }
  return db
    .select({
      id: productVariants.id,
      productId: products.id,
      productName: products.name,
      productStatus: products.status,
      sku: productVariants.sku,
      color: productVariants.color,
      size: productVariants.size,
      priceMnt: productVariants.priceMnt,
      stock: productVariants.stock,
      threshold: productVariants.lowStockThreshold,
      // Units held by unpaid orders (informational).
      held: sql<number>`(SELECT coalesce(sum(oi.qty - oi.restocked_qty), 0)::int FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.variant_id = ${productVariants.id} AND o.status = 'pending')`,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(...where))
    .orderBy(asc(products.position), asc(products.id), asc(productVariants.position), asc(productVariants.id));
}
