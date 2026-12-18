import { expect, test } from "@playwright/test";
import { buyOne, db, newEmail, PRODUCT_SLUG } from "./helpers";

const stockOf = async () =>
  Number(
    (
      await db().query<{ stock: number }>(
        `select v.stock from product_variants v join products p on p.id = v.product_id where p.slug = $1 limit 1`,
        [PRODUCT_SLUG],
      )
    ).rows[0].stock,
  );

test("guest cart → sign up → checkout → QPay (mock) → success → eBarimt → account", async ({ page }) => {
  const before = await stockOf();
  const email = newEmail("buyer");
  const orderId = await buyOne(page, email);

  // Success page reads state from the DB, not from the URL.
  await expect(page.getByRole("heading", { name: "Баярлалаа!" })).toBeVisible();
  await expect(page.getByText(`ORD-${orderId}`).first()).toBeVisible();

  // eBarimt receipt is issued inside this request and shown once.
  await page.getByRole("button", { name: "Баримт харах" }).click();
  await expect(page.getByText("ДДТД", { exact: true })).toBeVisible();

  // Order history shows it as paid.
  await page.goto("/account/orders", { waitUntil: "load" });
  await expect(page.getByText(`ORD-${orderId}`).first()).toBeVisible();

  const { rows } = await db().query<{ status: string; pay: string; receipts: number; queued: number }>(
    `select o.status,
            (select status from payments where order_id = o.id order by id desc limit 1) pay,
            (select count(*)::int from ebarimt_receipts where order_id = o.id and status = 'issued') receipts,
            (select count(*)::int from emails where order_id = o.id) queued
     from orders o where o.id = $1`,
    [orderId],
  );
  expect(rows[0]).toEqual({ status: "paid", pay: "paid", receipts: 1, queued: 0 }); // reserved test domain: nothing mailed
  expect(await stockOf()).toBe(before - 1);
});

test("checkout and account pages require sign-in", async ({ page }) => {
  for (const path of ["/checkout", "/account", "/account/orders", "/wishlist"]) {
    await page.goto(path, { waitUntil: "load" });
    await expect(page, path).toHaveURL(/\/auth\/sign-in/);
  }
});
