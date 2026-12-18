import { beforeEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));

import { deleteAccount, listOrders, orderDetail } from "@/server/account";
import { canReview, upsertReview } from "@/server/reviews";
import { testDb } from "../helpers/pglite";

let t: Awaited<ReturnType<typeof testDb>>;
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const u1 = { id: U1, name: "Бат Болд", email: "bat@shop.test" };
const u2 = { id: U2, name: "Hannah Williams", email: "hannah@shop.test" };

const q = async <R = Record<string, unknown>>(text: string, params: unknown[] = []) => (await t.client.query<R>(text, params)).rows;
const rating = async (productId: number) =>
  (await q<{ rating_avg: string; rating_count: number }>(`select rating_avg, rating_count from products where id = $1`, [productId]))[0];

/** An order for `userId` containing product 1 (variant 1), in the given status. */
async function order(userId: string, status: string): Promise<number> {
  const [o] = await q<{ id: number }>(
    `insert into orders(user_id, email, phone, status, subtotal_mnt, total_mnt, shipping_address)
     values ($1, 'x@shop.test', '99112233', $2, 68000, 68000, '{"name":"Б","phone":"99112233","district":"СБД","khoroo":"1","detail":"d"}')
     returning id`,
    [userId, status],
  );
  await q(
    `insert into order_items(order_id, product_id, variant_id, product_slug, name, sku, unit_price_mnt, qty) values ($1, 1, 1, 'vase', 'Ваар', 'VASE', 68000, 1)`,
    [o.id],
  );
  return o.id;
}

beforeEach(async () => {
  t = await testDb();
  holder.db = t.db;
  await t.client.exec(`
    insert into neon_auth."user"(id, name, email, role) values ('${U1}', 'Бат Болд', 'bat@shop.test', 'user'), ('${U2}', 'Hannah Williams', 'hannah@shop.test', 'user');
    insert into categories(slug, name) values ('c', 'C');
    insert into products(slug, name, category_id, description, brand, status) values ('vase', 'Ваар', 1, 'd', 'Maison', 'active'), ('mug', 'Аяга', 1, 'd', 'Maison', 'active');
    insert into product_variants(product_id, sku, price_mnt, stock) values (1, 'VASE', 68000, 5), (2, 'MUG', 35000, 5);
  `);
});

describe("reviews: delivered orders only", () => {
  it("rejects a review for every status except delivered", async () => {
    for (const status of ["pending", "paid", "processing", "shipped", "cancelled", "refunded"]) {
      await q(`delete from orders`);
      await order(U1, status);
      const r = await upsertReview(u1, { productId: 1, rating: 5, title: "", body: "Гоё байна" });
      expect(r.ok, status).toBe(false);
    }
    expect(await q(`select count(*)::int n from reviews`)).toEqual([{ n: 0 }]);
  });

  it("rejects a product that was not in the delivered order, and another user's order", async () => {
    await order(U1, "delivered");
    expect(await canReview(U1, 2)).toBe(false); // mug was never bought
    expect(await canReview(U2, 1)).toBe(false); // U1's order, not U2's
    expect((await upsertReview(u2, { productId: 1, rating: 1, title: "", body: "муу" })).ok).toBe(false);
  });

  it("accepts after delivery; writing again updates the same review; rating is recomputed", async () => {
    await order(U1, "delivered");
    await order(U2, "delivered");
    expect(await upsertReview(u1, { productId: 1, rating: 5, title: "Гоё", body: "Маш сайн чанартай" })).toEqual({ ok: true, created: true });
    expect(await upsertReview(u2, { productId: 1, rating: 2, title: "", body: "Жижиг юм" })).toEqual({ ok: true, created: true });
    expect(await rating(1)).toEqual({ rating_avg: "3.50", rating_count: 2 });

    expect(await upsertReview(u1, { productId: 1, rating: 4, title: "Засав", body: "Зүгээр" })).toEqual({ ok: true, created: false });
    expect(await q(`select count(*)::int n from reviews where user_id = $1`, [U1])).toEqual([{ n: 1 }]);
    expect(await rating(1)).toEqual({ rating_avg: "3.00", rating_count: 2 });

    const names = (await q<{ author_name: string }>(`select author_name from reviews order by author_name`)).map((r) => r.author_name);
    expect(names).toEqual(["Hannah W.", "Бат Б."]);
  });
});

describe("account", () => {
  it("lists and opens only the user's own orders; pending orders inside the hold are payable", async () => {
    const mine = await order(U1, "delivered");
    const pending = await order(U1, "pending");
    await q(`update orders set hold_expires_at = now() + interval '10 minutes' where id = $1`, [pending]);
    const theirs = await order(U2, "paid");

    const list = await listOrders(U1);
    expect(list.map((o) => o.id).sort()).toEqual([mine, pending].sort());
    expect(list.find((o) => o.id === pending)?.payable).toBe(true);
    expect(list.find((o) => o.id === mine)).toMatchObject({ payable: false, itemCount: 1, firstItem: { name: "Ваар" } });

    expect(await orderDetail(theirs, U1)).toBeNull();
    expect((await orderDetail(mine, U1))?.order.id).toBe(mine);

    await q(`update orders set hold_expires_at = now() - interval '1 minute' where id = $1`, [pending]);
    expect((await listOrders(U1)).find((o) => o.id === pending)?.payable).toBe(false);
  });

  it("delete: user, cart, wishlist and reviews go; orders stay anonymised; ratings recomputed", async () => {
    const o1 = await order(U1, "delivered");
    await order(U2, "delivered");
    await upsertReview(u1, { productId: 1, rating: 1, title: "", body: "муу" });
    await upsertReview(u2, { productId: 1, rating: 5, title: "", body: "гоё" });
    const [cart] = await q<{ id: string }>(`insert into carts(user_id) values ($1) returning id`, [U1]);
    await q(`insert into cart_items(cart_id, variant_id, qty) values ($1, 2, 1)`, [cart.id]);
    await q(`insert into wishlist_items(user_id, product_id) values ($1, 2)`, [U1]);
    expect(await rating(1)).toEqual({ rating_avg: "3.00", rating_count: 2 });

    await deleteAccount(U1);

    expect(await q(`select id from neon_auth."user" where id = $1`, [U1])).toEqual([]);
    expect(await q(`select count(*)::int n from carts where user_id = $1`, [U1])).toEqual([{ n: 0 }]);
    expect(await q(`select count(*)::int n from cart_items where cart_id = $1`, [cart.id])).toEqual([{ n: 0 }]);
    expect(await q(`select count(*)::int n from wishlist_items where user_id = $1`, [U1])).toEqual([{ n: 0 }]);
    expect(await q(`select count(*)::int n from reviews where user_id = $1`, [U1])).toEqual([{ n: 0 }]);
    expect(await q(`select user_id, total_mnt from orders where id = $1`, [o1])).toEqual([{ user_id: null, total_mnt: 68000 }]);
    expect(await rating(1)).toEqual({ rating_avg: "5.00", rating_count: 1 });
    // The other user is untouched.
    expect(await q(`select count(*)::int n from reviews where user_id = $1`, [U2])).toEqual([{ n: 1 }]);
  });
});
