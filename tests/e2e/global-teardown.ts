import { closeDb, db, E2E_DOMAIN } from "./helpers";

/**
 * Removes everything the e2e run created: orders (with their payments,
 * receipts, emails), restores the stock they held, then deletes the test
 * users (cascades sessions, carts, wishlist, reviews). Only *.e2e.maison.test.
 */
export default async function globalTeardown() {
  const like = `%@${E2E_DOMAIN}`;
  const c = await db().connect();
  try {
    await c.query("begin");
    const { rows } = await c.query<{ id: number }>(`select id from orders where email like $1`, [like]);
    const ids = rows.map((r) => r.id);
    if (ids.length) {
      // Give back stock still held by these orders (not cancelled, not already restocked).
      await c.query(
        `update product_variants v set stock = v.stock + x.qty
         from (select oi.variant_id, sum(oi.qty - oi.restocked_qty)::int qty
               from order_items oi join orders o on o.id = oi.order_id
               where o.id = any($1) and o.status <> 'cancelled' and oi.variant_id is not null
               group by oi.variant_id) x
         where v.id = x.variant_id`,
        [ids],
      );
      for (const t of ["emails", "payment_events", "payments", "ebarimt_receipts", "refunds"]) await c.query(`delete from ${t} where order_id = any($1)`, [ids]);
      await c.query(`delete from orders where id = any($1)`, [ids]);
    }
    const users = await c.query(`delete from neon_auth."user" where email like $1 returning id`, [like]);
    await c.query("commit");
    console.log(`[e2e teardown] removed ${ids.length} orders, ${users.rowCount} users`);
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
    await closeDb();
  }
}
