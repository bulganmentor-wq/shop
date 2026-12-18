import { describe, expect, it, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
const { parseOrderId } = await import("@/server/orders");

describe("parseOrderId", () => {
  it.each([
    ["1042", 1042],
    ["ORD-1042", 1042],
    ["ord-7", 7],
  ])("%s → %d", (raw, id) => expect(parseOrderId(raw)).toBe(id));
  it.each(["", "abc", "1042; drop table", "-1", "1".repeat(12)])("rejects %s", (raw) => expect(parseOrderId(raw)).toBeNull());
});
