import "server-only";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { rowsOf } from "@/db/rows";
import { productMedia, products, productVariants } from "@/db/schema";
import { MAX_ORDER_MNT } from "@/lib/constants";
import { isUniqueViolation } from "./admin-orders";

/** Media must be served by hosts next/image is configured for (next.config.ts). */
const MEDIA_HOSTS = ["ik.imagekit.io", "placehold.co"];
const mediaUrl = z.url({ protocol: /^https$/ }).refine((u) => MEDIA_HOSTS.includes(new URL(u).hostname), "Зөвхөн ImageKit-ийн хаяг зөвшөөрнө");

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const ProductInput = z
  .object({
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(2, "Нэр хамгийн багадаа 2 тэмдэгт").max(120),
    slug: z
      .string()
      .trim()
      .max(80)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug зөвхөн латин жижиг үсэг, тоо, зураас"),
    description: z.string().trim().max(5000),
    highlights: z.array(z.string().trim().min(1).max(160)).max(10),
    categoryId: z.number().int().positive("Ангилал сонгоно уу"),
    brand: z.string().trim().min(1).max(60),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20),
    specs: z.array(z.tuple([z.string().trim().min(1).max(60), z.string().trim().min(1).max(200)])).max(30),
    colors: z
      .array(z.object({ name: z.string().trim().min(1).max(40), hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Өнгөний код #RRGGBB"), image: mediaUrl.optional() }))
      .max(12),
    status: z.enum(["draft", "active", "archived"]),
    seoTitle: nullableText(70),
    seoDescription: nullableText(160),
    media: z.array(z.object({ type: z.enum(["image", "video"]), url: mediaUrl, alt: z.string().trim().max(200) })).max(20),
    variants: z
      .array(
        z.object({
          id: z.number().int().positive().optional(),
          sku: z.string().trim().toUpperCase().min(1, "SKU заавал").max(60),
          color: nullableText(40),
          size: nullableText(20),
          priceMnt: z.number().int().min(100, "Үнэ 100₮-өөс их").max(MAX_ORDER_MNT),
          compareAtMnt: z.number().int().positive().max(MAX_ORDER_MNT).nullable(),
          stock: z.number().int().min(0).max(1_000_000),
          lowStockThreshold: z.number().int().min(0).max(10_000),
        }),
      )
      .min(1, "Хамгийн багадаа нэг хувилбар (variant)")
      .max(100),
  })
  .superRefine((p, ctx) => {
    if (p.media.filter((m) => m.type === "video").length > 1) ctx.addIssue({ code: "custom", path: ["media"], message: "Нэг л видео оруулна" });
    const skus = new Set<string>();
    const combos = new Set<string>();
    const colorNames = new Set(p.colors.map((c) => c.name));
    if (colorNames.size !== p.colors.length) ctx.addIssue({ code: "custom", path: ["colors"], message: "Өнгөний нэр давхардсан" });
    p.variants.forEach((v, i) => {
      if (skus.has(v.sku)) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: `SKU «${v.sku}» давхардсан` });
      skus.add(v.sku);
      const combo = `${v.color ?? ""}|${v.size ?? ""}`;
      if (combos.has(combo)) ctx.addIssue({ code: "custom", path: ["variants", i, "size"], message: "Ижил өнгө + хэмжээтэй хувилбар давхардсан" });
      combos.add(combo);
      if (v.color && p.colors.length > 0 && !colorNames.has(v.color)) {
        ctx.addIssue({ code: "custom", path: ["variants", i, "color"], message: `«${v.color}» өнгө өнгөний жагсаалтад алга` });
      }
      if (v.compareAtMnt !== null && v.compareAtMnt <= v.priceMnt) {
        ctx.addIssue({ code: "custom", path: ["variants", i, "compareAtMnt"], message: "Хуучин үнэ одоогийн үнээс их байх ёстой" });
      }
    });
  });
export type ProductInput = z.input<typeof ProductInput>;
type ProductData = z.output<typeof ProductInput>;

export type SaveResult = { ok: true; id: number; slug: string } | { ok: false; error: string; field?: string };

const CONSTRAINT_MESSAGES: Record<string, [string, string]> = {
  products_slug_unique: ["Энэ slug-тай бараа аль хэдийн байна", "slug"],
  product_variants_sku_unique: ["Энэ SKU өөр бараанд ашиглагдсан байна", "variants"],
  variants_product_color_size: ["Ижил өнгө + хэмжээтэй хувилбар давхардсан", "variants"],
};

function constraintOf(e: unknown): string | undefined {
  for (let x: unknown = e; x; x = (x as { cause?: unknown }).cause) {
    const c = (x as { constraint?: string; constraint_name?: string }).constraint ?? (x as { constraint_name?: string }).constraint_name;
    if (c) return c;
  }
  return undefined;
}

/** Product, variants and media in one transaction. */
export async function saveProduct(p: ProductData): Promise<SaveResult> {
  try {
    return await db.transaction(async (tx) => {
      const values = {
        name: p.name,
        slug: p.slug,
        description: p.description,
        highlights: p.highlights,
        categoryId: p.categoryId,
        brand: p.brand,
        tags: [...new Set(p.tags)],
        specs: p.specs,
        colors: p.colors,
        status: p.status,
        seoTitle: p.seoTitle,
        seoDescription: p.seoDescription,
        updatedAt: sql`now()`,
      };
      let id: number;
      if (p.id) {
        const [u] = await tx.update(products).set(values).where(eq(products.id, p.id)).returning({ id: products.id });
        if (!u) return { ok: false as const, error: "Бараа олдсонгүй" };
        id = u.id;
      } else {
        const [{ pos }] = rowsOf<{ pos: number }>(await tx.execute(sql`SELECT coalesce(max(position), 0) + 1 AS pos FROM products`));
        const [ins] = await tx.insert(products).values({ ...values, position: Number(pos) }).returning({ id: products.id });
        id = ins.id;
      }

      // Variants: update kept ones, delete removed ones, insert new ones.
      const keepIds = p.variants.flatMap((v) => (v.id ? [v.id] : []));
      const removed = await tx
        .select({ id: productVariants.id })
        .from(productVariants)
        .where(and(eq(productVariants.productId, id), keepIds.length ? notInArray(productVariants.id, keepIds) : undefined));
      if (removed.length) {
        const held = rowsOf(
          await tx.execute(sql`
            SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
            WHERE o.status = 'pending' AND oi.variant_id IN ${sql.raw(`(${removed.map((r) => Number(r.id)).join(",")})`)} LIMIT 1`),
        );
        if (held.length) return { ok: false as const, error: "Төлбөр хүлээгдэж буй захиалгатай хувилбарыг устгах боломжгүй. Түүний оронд нөөцийг 0 болгоно уу.", field: "variants" };
        await tx.delete(productVariants).where(inArray(productVariants.id, removed.map((r) => r.id)));
      }
      for (const [i, v] of p.variants.entries()) {
        const row = { sku: v.sku, color: v.color, size: v.size, priceMnt: v.priceMnt, compareAtMnt: v.compareAtMnt, stock: v.stock, lowStockThreshold: v.lowStockThreshold, position: i };
        if (v.id) {
          const [u] = await tx
            .update(productVariants)
            .set(row)
            .where(and(eq(productVariants.id, v.id), eq(productVariants.productId, id)))
            .returning({ id: productVariants.id });
          if (!u) return { ok: false as const, error: "Хувилбар өөр бараанд хамаарч байна. Хуудсаа шинэчилнэ үү.", field: "variants" };
        } else {
          await tx.insert(productVariants).values({ ...row, productId: id });
        }
      }

      await tx.delete(productMedia).where(eq(productMedia.productId, id));
      if (p.media.length) {
        await tx.insert(productMedia).values(p.media.map((m, i) => ({ productId: id, type: m.type, url: m.url, alt: m.alt || p.name, position: i })));
      }
      return { ok: true as const, id, slug: p.slug };
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const [message, field] = CONSTRAINT_MESSAGES[constraintOf(e) ?? ""] ?? ["Давхардсан утга байна (slug эсвэл SKU)", undefined];
      return { ok: false, error: message, field };
    }
    throw e;
  }
}

export async function setProductStatus(id: number, status: "draft" | "active" | "archived") {
  const [r] = await db.update(products).set({ status, updatedAt: sql`now()` }).where(eq(products.id, id)).returning({ slug: products.slug });
  return r ?? null;
}

/**
 * Sets a variant's stock only if it still equals what the admin saw, so a
 * concurrent checkout's decrement is never overwritten.
 */
export async function setVariantStock(variantId: number, expected: number, stock: number): Promise<{ ok: true } | { ok: false; error: string; current?: number }> {
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > 1_000_000) return { ok: false, error: "Нөөц 0-ээс их бүхэл тоо байна" };
  const [u] = await db
    .update(productVariants)
    .set({ stock })
    .where(and(eq(productVariants.id, variantId), eq(productVariants.stock, expected)))
    .returning({ id: productVariants.id });
  if (u) return { ok: true };
  const [cur] = await db.select({ stock: productVariants.stock }).from(productVariants).where(eq(productVariants.id, variantId));
  if (!cur) return { ok: false, error: "Хувилбар олдсонгүй" };
  return { ok: false, error: `Нөөц энэ хооронд өөрчлөгдсөн (одоо ${cur.stock}). Дахин оруулна уу.`, current: cur.stock };
}
