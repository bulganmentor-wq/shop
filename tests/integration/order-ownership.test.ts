/**
 * Read-only check against the configured database (seed data): orders are
 * only returned to their owner. Skipped when DATABASE_URL is not set.
 */
import { config } from "dotenv";
import { describe, expect, it } from "vitest";

config({ path: ".env.local" });
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("order ownership (DB)", async () => {
  const { getOrderForUser } = await import("@/server/orders");
  const { db } = await import("@/db");
  const { orders } = await import("@/db/schema");

  it("another user cannot read an existing order", async () => {
    const [any] = await db.select({ id: orders.id }).from(orders).limit(1);
    expect(any, "seed data expected").toBeDefined();
    const stranger = "00000000-0000-4000-8000-000000000001";
    await expect(getOrderForUser(any.id, stranger)).resolves.toBeNull();
  });

  it("invalid ids never hit a row", async () => {
    await expect(getOrderForUser(-1, "00000000-0000-4000-8000-000000000001")).resolves.toBeNull();
  });
});
