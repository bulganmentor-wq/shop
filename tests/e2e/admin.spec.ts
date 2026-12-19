import { expect, test, type Page } from "@playwright/test";
import { buyOne, db, newEmail, signUp } from "./helpers";

/**
 * notFound() inside a streamed Suspense boundary keeps HTTP 200 (documented
 * Next behaviour) but renders the not-found UI and a noindex tag — assert those.
 */
async function expectNotFound(page: Page, path: string, heading: string, secret: string) {
  await page.goto(path, { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  await expect(page.getByText(secret)).toHaveCount(0);
}

test("admin fulfils an order; access control holds for customers and other users", async ({ browser }) => {
  // Customer buys.
  const customer = await browser.newContext();
  const cPage = await customer.newPage();
  const orderId = await buyOne(cPage, newEmail("customer"));

  // A second, ordinary user: cannot see the customer's order, cannot open /admin.
  const other = await browser.newContext();
  const oPage = await other.newPage();
  const adminEmail = newEmail("admin");
  await signUp(oPage, adminEmail, "/account");
  await expectNotFound(oPage, `/account/orders/${orderId}`, "Захиалга олдсонгүй", "E2E туршилтын хаяг");
  await expectNotFound(oPage, "/admin", "Энэ өрөө хоосон байна", "Хянах самбар");

  // Promote that user (role is read from the database on every request).
  await db().query(`update neon_auth."user" set role = 'admin' where email = $1`, [adminEmail]);
  await oPage.goto(`/admin/orders/${orderId}`, { waitUntil: "load" });
  await expect(oPage.getByText(`ORD-${orderId}`).first()).toBeVisible();

  // State machine: a paid order offers processing / cancel, never "paid".
  await expect(oPage.getByRole("button", { name: "Бэлтгэж эхлэх" })).toBeVisible();
  await expect(oPage.getByRole("button", { name: /Төлсөн/ })).toHaveCount(0);

  await oPage.getByRole("button", { name: "Бэлтгэж эхлэх" }).click();
  await oPage.getByRole("button", { name: "Батлах" }).click();
  await expect(oPage.getByRole("button", { name: "Илгээсэн гэж тэмдэглэх" })).toBeVisible();

  await oPage.getByRole("button", { name: "Илгээсэн гэж тэмдэглэх" }).click();
  const dialog = oPage.getByRole("dialog");
  await dialog.getByPlaceholder(/Монгол шуудан/).fill("Maison хүргэлт");
  await dialog.getByLabel("Илгээмжийн дугаар").fill("E2E-TRACK-1");
  await dialog.getByRole("button", { name: "Батлах" }).click();
  await expect(oPage.getByRole("button", { name: "Хүргэгдсэн гэж тэмдэглэх" })).toBeVisible();

  // The customer sees the shipment with carrier and tracking number.
  await cPage.goto(`/account/orders/${orderId}`, { waitUntil: "load" });
  await expect(cPage.getByText("E2E-TRACK-1")).toBeVisible();

  const { rows } = await db().query<{ status: string }>(`select status from orders where id = $1`, [orderId]);
  expect(rows[0].status).toBe("shipped");

  // The customer is not an admin.
  await expectNotFound(cPage, `/admin/orders/${orderId}`, "Энэ өрөө хоосон байна", "Илгээсэн гэж тэмдэглэх");

  await customer.close();
  await other.close();
});
