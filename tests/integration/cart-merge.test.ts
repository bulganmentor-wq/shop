import { beforeEach, describe, expect, it } from "vitest";
import { mergeGuestCart } from "@/server/cart-merge";
import { testDb } from "../helpers/pglite";

const USER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const GUEST = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER_CART = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

let t: Awaited<ReturnType<typeof testDb>>;

const items = async (cartId: string) =>
  (await t.client.query<{ variant_id: number; qty: number }>(`select variant_id, qty from cart_items where cart_id = $1 order by variant_id`, [cartId])).rows;
const cartExists = async (id: string) => (await t.client.query(`select 1 from carts where id = $1`, [id])).rows.length > 0;

describe("guest cart merges into the user's cart on sign-in", () => {
  beforeEach(async () => {
    t = await testDb();
    await t.client.exec(`
      insert into neon_auth."user"(id, email) values ('${USER}', 'u@example.com'), ('${OTHER}', 'o@example.com');
      insert into categories(slug, name) values ('c', 'C');
      insert into products(slug, name, category_id, description, brand, status) values ('p', 'P', 1, 'd', 'Maison', 'active');
      insert into product_variants(product_id, sku, size, price_mnt, stock) values (1, 'S', 'S', 1000, 50), (1, 'M', 'M', 1000, 50), (1, 'L', 'L', 1000, 50);
      insert into carts(id) values ('${GUEST}');
      insert into cart_items(cart_id, variant_id, qty) values ('${GUEST}', 1, 2), ('${GUEST}', 2, 60);
    `);
  });

  it("claims the guest cart when the user has none", async () => {
    expect(await mergeGuestCart(t.db, GUEST, USER)).toBe(GUEST);
    expect(await items(GUEST)).toEqual([{ variant_id: 1, qty: 2 }, { variant_id: 2, qty: 60 }]);
    const owner = (await t.client.query<{ user_id: string }>(`select user_id from carts where id = $1`, [GUEST])).rows[0];
    expect(owner.user_id).toBe(USER);
  });

  it("adds quantities into the existing user cart (capped at 99) and deletes the guest cart", async () => {
    await t.client.exec(`
      insert into carts(id, user_id) values ('${USER_CART}', '${USER}');
      insert into cart_items(cart_id, variant_id, qty) values ('${USER_CART}', 2, 50), ('${USER_CART}', 3, 1);
    `);
    expect(await mergeGuestCart(t.db, GUEST, USER)).toBe(USER_CART);
    expect(await items(USER_CART)).toEqual([
      { variant_id: 1, qty: 2 },
      { variant_id: 2, qty: 99 },
      { variant_id: 3, qty: 1 },
    ]);
    expect(await cartExists(GUEST)).toBe(false);
  });

  it("is idempotent: a second call (stale cookie) changes nothing", async () => {
    await t.client.exec(`insert into carts(id, user_id) values ('${USER_CART}', '${USER}');`);
    await mergeGuestCart(t.db, GUEST, USER);
    const once = await items(USER_CART);
    expect(await mergeGuestCart(t.db, GUEST, USER)).toBe(USER_CART);
    expect(await items(USER_CART)).toEqual(once);
  });

  it("never merges a cart that belongs to another user", async () => {
    await t.client.exec(`
      update carts set user_id = '${OTHER}' where id = '${GUEST}';
      insert into carts(id, user_id) values ('${USER_CART}', '${USER}');
    `);
    expect(await mergeGuestCart(t.db, GUEST, USER)).toBe(USER_CART);
    expect(await items(USER_CART)).toEqual([]);
    expect(await items(GUEST)).toHaveLength(2);
  });

  it("returns the user's cart when there is no guest cookie", async () => {
    expect(await mergeGuestCart(t.db, null, USER)).toBeNull();
    await t.client.exec(`insert into carts(id, user_id) values ('${USER_CART}', '${USER}');`);
    expect(await mergeGuestCart(t.db, null, USER)).toBe(USER_CART);
  });
});
