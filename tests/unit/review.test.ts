import { describe, expect, it } from "vitest";
import { ReviewInput, reviewAuthorName } from "@/lib/review";

describe("reviewAuthorName", () => {
  it("first name + last initial", () => {
    expect(reviewAuthorName("Hannah Williams")).toBe("Hannah W.");
    expect(reviewAuthorName("  Бат-Эрдэнэ   өлзий ")).toBe("Бат-Эрдэнэ Ө.");
    expect(reviewAuthorName("Anna Maria Lopez")).toBe("Anna L.");
  });
  it("single name as is; empty name never leaks the e-mail", () => {
    expect(reviewAuthorName("Болд")).toBe("Болд");
    expect(reviewAuthorName("", "secret.person@mail.mn")).toBe("S.");
    expect(reviewAuthorName(null, null)).toBe("Худалдан авагч");
  });
});

describe("ReviewInput", () => {
  it("validates rating and lengths", () => {
    expect(ReviewInput.safeParse({ productId: 1, rating: 0, body: "сайн" }).success).toBe(false);
    expect(ReviewInput.safeParse({ productId: 1, rating: 6, body: "сайн" }).success).toBe(false);
    expect(ReviewInput.safeParse({ productId: 1, rating: 4.5, body: "сайн" }).success).toBe(false);
    expect(ReviewInput.safeParse({ productId: 1, rating: 5, body: "  " }).success).toBe(false);
    expect(ReviewInput.safeParse({ productId: 1, rating: 5, body: "x".repeat(2001) }).success).toBe(false);
    expect(ReviewInput.parse({ productId: 1, rating: 5, body: " сайн " })).toEqual({ productId: 1, rating: 5, title: "", body: "сайн" });
  });
});
