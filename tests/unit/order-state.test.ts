import { describe, expect, it } from "vitest";
import { orderStatus, type OrderStatus } from "@/db/schema";
import { ADMIN_TRANSITIONS, canAdminTransition } from "@/lib/order-state";

const ALL = orderStatus.enumValues as readonly OrderStatus[];

describe("order state machine (admin)", () => {
  it("never lets an admin set paid, from any status", () => {
    for (const from of ALL) expect(canAdminTransition(from, "paid")).toBe(false);
  });

  it("never lets an admin set refund statuses directly", () => {
    for (const from of ALL) {
      expect(canAdminTransition(from, "refunded")).toBe(false);
      expect(canAdminTransition(from, "partially_refunded")).toBe(false);
    }
  });

  it("cancelling is only possible before payment", () => {
    for (const from of ALL) expect(canAdminTransition(from, "cancelled")).toBe(from === "pending");
  });

  it("allows the fulfilment path and nothing backwards", () => {
    expect(canAdminTransition("paid", "processing")).toBe(true);
    expect(canAdminTransition("processing", "shipped")).toBe(true);
    expect(canAdminTransition("shipped", "delivered")).toBe(true);
    expect(canAdminTransition("delivered", "shipped")).toBe(false);
    expect(canAdminTransition("shipped", "processing")).toBe(false);
    expect(canAdminTransition("pending", "shipped")).toBe(false);
    expect(canAdminTransition("cancelled", "processing")).toBe(false);
  });

  it("terminal statuses have no exits", () => {
    for (const s of ["delivered", "cancelled", "refunded"] as const) expect(ADMIN_TRANSITIONS[s]).toEqual([]);
  });
});
