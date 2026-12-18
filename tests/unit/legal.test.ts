import { describe, expect, it } from "vitest";
import { LEGAL } from "@/lib/legal";

const all = (slug: keyof typeof LEGAL) => LEGAL[slug].sections.flatMap((s) => [s.h, ...(s.p ?? []), ...(s.list ?? [])]).join("\n");

describe("legal drafts", () => {
  it("privacy: account deletion is the in-app button (not an email request)", () => {
    const t = all("privacy");
    expect(t).toContain("«Бүртгэл устгах» товчийг");
    expect(t).toContain("Имэйлээр хүсэлт илгээх шаардлагагүй");
    expect(t).not.toMatch(/имэйлээр (хүсэлт )?(илгээж|бичиж) устга/i);
  });

  it("privacy names every real third party", () => {
    const t = all("privacy");
    for (const name of ["Neon", "Vercel", "Verify.MN", "QPay", "eBarimt", "OpenAI", "Fingerprint", "Resend", "ImageKit"]) expect(t, name).toContain(name);
    expect(t).toContain("хадгалдаггүй"); // lottery / QR not stored
  });

  it("terms has an AI section; shipping-returns: 7 days, Ulaanbaatar only", () => {
    expect(LEGAL.terms.sections.some((s) => s.h.includes("AI"))).toBe(true);
    const sr = all("shipping-returns");
    expect(sr).toContain("7 хоног");
    expect(sr).toContain("зөвхөн Улаанбаатар");
  });

  it("every draft flags lawyer review", () => {
    for (const slug of Object.keys(LEGAL) as (keyof typeof LEGAL)[]) expect(all(slug), slug).toMatch(/хуульчаар хянуулах/i);
  });
});
