import { neonConfig, Pool } from "@neondatabase/serverless";
import { config } from "dotenv";
import { expect, type Page } from "@playwright/test";
import ws from "ws";

config({ path: ".env.local", quiet: true });
neonConfig.webSocketConstructor = ws;

/** Reserved TLD: never deliverable, never mailed by the app, purged after the run. */
export const E2E_DOMAIN = "e2e.maison.test";
export const PRODUCT_SLUG = "speckled-mug-set";

let pool: Pool | undefined;
export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for e2e");
  pool ??= new Pool({ connectionString: url, max: 2 });
  return pool;
}
export async function closeDb() {
  await pool?.end();
  pool = undefined;
}

export function newEmail(tag: string) {
  return `${tag}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@${E2E_DOMAIN}`;
}

export async function signUp(page: Page, email: string, next: string, name = "Тест Хэрэглэгч") {
  await page.goto(`/auth/sign-up?next=${encodeURIComponent(next)}`, { waitUntil: "load" });
  await page.locator("#name").fill(name);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("e2e-Passw0rd!");
  await page.getByRole("button", { name: "Бүртгүүлэх" }).click();
  await page.waitForURL((u) => u.pathname === next.split("?")[0], { timeout: 60_000 });
}

/** Guest adds one item, signs up at checkout, places the order and pays (mock). Returns the order id. */
export async function buyOne(page: Page, email: string): Promise<number> {
  await page.goto(`/products/${PRODUCT_SLUG}`, { waitUntil: "load" });
  await page.getByRole("button", { name: /^Сагсанд нэмэх/ }).click();
  // The cart drawer opens with the item (server-confirmed, not just optimistic).
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Сагс (1)")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Төлбөр рүү" }).or(drawer.getByRole("link", { name: "Төлбөр рүү" }))).toBeVisible();

  // Checkout requires an account; the guest cart is merged after sign-up.
  await signUp(page, email, "/checkout");
  await page.locator("#phone").fill("99112233");
  await page.locator("#district").selectOption("Сүхбаатар");
  await page.locator("#khoroo").fill("1-р хороо");
  await page.locator("#detail").fill("E2E туршилтын хаяг, 1 тоот");
  await page.getByRole("button", { name: /^QPay-ээр төлөх/ }).click();

  await page.waitForURL(/\/checkout\/pay\/\d+/, { timeout: 60_000 });
  const orderId = Number(page.url().match(/\/checkout\/pay\/(\d+)/)![1]);
  await expect(page.getByText(`ORD-${orderId}`).first()).toBeVisible();
  await page.getByRole("button", { name: "Төлсөн болгох (mock)" }).click();
  await page.waitForURL(new RegExp(`/checkout/success/${orderId}`), { timeout: 60_000 });
  return orderId;
}
