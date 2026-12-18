import { z } from "zod";

/**
 * Public review byline: first name + initial of the last name ("Hannah W.",
 * "Болд Б."). A single-word name is shown as is; an empty one falls back to
 * the e-mail's local part initial so no full address is ever published.
 */
export function reviewAuthorName(name: string | null | undefined, email?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    const local = (email ?? "").split("@")[0]?.trim();
    return local ? `${local[0]!.toUpperCase()}.` : "Худалдан авагч";
  }
  if (parts.length === 1) return parts[0]!;
  const last = parts[parts.length - 1]!;
  return `${parts[0]} ${Array.from(last)[0]!.toUpperCase()}.`;
}

export const ReviewInput = z.object({
  productId: z.number().int().positive(),
  rating: z.number().int().min(1, "Од сонгоно уу").max(5),
  title: z.string().trim().max(100, "Гарчиг 100 тэмдэгтээс ихгүй").default(""),
  body: z.string().trim().min(3, "Сэтгэгдлээ бичнэ үү").max(2000, "2000 тэмдэгтээс ихгүй"),
});
export type ReviewInput = z.infer<typeof ReviewInput>;
