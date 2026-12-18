import { describe, expect, it } from "vitest";
import { slugify } from "@/lib/slug";

const SLUG_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("slugify", () => {
  it("transliterates Mongolian Cyrillic", () => {
    expect(slugify("Царс ширээ 120см")).toBe("tsars-shiree-120sm");
    expect(slugify("Өнгөт үүргэвч")).toBe("ungut-uurgevch");
    expect(slugify("Хөнжил")).toBe("khunjil");
  });

  it("keeps Latin, strips accents and punctuation", () => {
    expect(slugify("  Arc Walnut — Side Table! ")).toBe("arc-walnut-side-table");
    expect(slugify("Café crème")).toBe("cafe-creme");
  });

  it("always satisfies the product slug rule (or is empty)", () => {
    for (const s of ["---", "Ваар (L)", "a".repeat(79) + " b", "100% ноос", "ъь"]) {
      const out = slugify(s);
      expect(out.length).toBeLessThanOrEqual(80);
      if (out) expect(out).toMatch(SLUG_RULE);
    }
  });
});
