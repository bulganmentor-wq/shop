import { describe, expect, it } from "vitest";
import { safeNext, signInUrl } from "@/lib/auth/redirect";

describe("safeNext (?next= must stay on-site)", () => {
  it.each([
    ["/checkout", "/checkout"],
    ["/account/orders/1042?tab=items", "/account/orders/1042?tab=items"],
    ["%2Fwishlist", "/wishlist"],
  ])("allows internal path %s", (raw, expected) => expect(safeNext(raw)).toBe(expected));

  it.each([
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "%2F%2Fevil.example",
    "javascript:alert(1)",
    "/foo\nbar",
    "/auth/sign-in",
    "",
    null,
    "%E0%A4%A",
  ])("rejects %s", (raw) => expect(safeNext(raw as string | null)).toBe("/"));

  it("builds a sign-in URL with an encoded back-link", () => {
    expect(signInUrl("/checkout?x=1")).toBe("/auth/sign-in?next=%2Fcheckout%3Fx%3D1");
  });
});
