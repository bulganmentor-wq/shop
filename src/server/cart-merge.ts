import { sql } from "drizzle-orm";

/** Minimal executor shape shared by the Neon drizzle client and test drivers. */
type Exec = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  Array.isArray(r) ? r : ((r as { rows?: Record<string, unknown>[] }).rows ?? []);

/**
 * Attach a guest cart to a signed-in user.
 * - User has no cart yet → the guest cart is claimed (one UPDATE).
 * - Otherwise → lines are moved in ONE statement: quantities add up, capped at 99,
 *   and the guest cart is deleted. Only carts with user_id IS NULL are ever touched,
 *   so another user's cart can never be merged.
 * Returns the user's cart id (or null if neither cart exists).
 */
export async function mergeGuestCart(db: Exec, guestCartId: string | null, userId: string): Promise<string | null> {
  if (guestCartId) {
    const claimed = rowsOf(
      await db.execute(sql`
        UPDATE carts SET user_id = ${userId}, updated_at = now()
        WHERE id = ${guestCartId} AND user_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM carts WHERE user_id = ${userId})
        RETURNING id`),
    );
    if (claimed[0]) return String(claimed[0].id);

    const merged = rowsOf(
      await db.execute(sql`
        WITH target AS (
          SELECT id FROM carts WHERE user_id = ${userId}
        ), guest AS (
          SELECT id FROM carts WHERE id = ${guestCartId} AND user_id IS NULL
        ), moved AS (
          DELETE FROM cart_items WHERE cart_id = (SELECT id FROM guest)
          RETURNING variant_id, qty
        ), ins AS (
          INSERT INTO cart_items (cart_id, variant_id, qty)
          SELECT (SELECT id FROM target), variant_id, LEAST(qty, 99) FROM moved
          WHERE EXISTS (SELECT 1 FROM target)
          ON CONFLICT (cart_id, variant_id)
          DO UPDATE SET qty = LEAST(cart_items.qty + EXCLUDED.qty, 99)
          RETURNING 1
        ), gone AS (
          DELETE FROM carts WHERE id = (SELECT id FROM guest) AND EXISTS (SELECT 1 FROM target)
          RETURNING 1
        )
        SELECT (SELECT id FROM target) AS id, (SELECT count(*) FROM ins) AS n`),
    );
    if (merged[0]?.id) return String(merged[0].id);
  }
  const own = rowsOf(await db.execute(sql`SELECT id FROM carts WHERE user_id = ${userId}`));
  return own[0] ? String(own[0].id) : null;
}
