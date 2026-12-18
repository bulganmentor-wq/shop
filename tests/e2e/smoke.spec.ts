import { expect, test } from "@playwright/test";
import { PRODUCT_SLUG } from "./helpers";

/** Public pages render, have one h1, no console errors and no horizontal scroll (desktop and mobile). */
const PAGES = ["/", "/products", "/categories/ceramics", `/products/${PRODUCT_SLUG}`, "/compare", "/legal/terms", "/legal/privacy", "/legal/shipping-returns"];

for (const path of PAGES) {
  test(`renders ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    const res = await page.goto(path, { waitUntil: "load" });
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "horizontal overflow").toBe(true);
    expect(errors).toEqual([]);
  });
}

test("unknown page is a 404 with the store's not-found page", async ({ page }) => {
  const res = await page.goto("/no-such-room", { waitUntil: "load" });
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Энэ өрөө хоосон байна" })).toBeVisible();
});

test("SEO basics: robots, sitemap, Open Graph", async ({ request, page }) => {
  expect((await request.get("/robots.txt")).status()).toBe(200);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`/products/${PRODUCT_SLUG}`);
  await page.goto(`/products/${PRODUCT_SLUG}`, { waitUntil: "load" });
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/products/${PRODUCT_SLUG}$`));
});
