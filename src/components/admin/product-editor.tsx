"use client";

import { upload } from "@imagekit/next";
import { ArrowDown, ArrowUp, ImagePlus, Link2, Plus, Sparkles, Trash2, Video } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { slugify } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { saveProductAction } from "@/server/admin-actions";
import type { ProductInput } from "@/server/admin-products";

// ─── Form state (strings for inputs; converted on save) ─────────────────────
type Media = { type: "image" | "video"; url: string; alt: string };
type Color = { name: string; hex: string };
type Variant = { id?: number; sku: string; color: string; size: string; price: string; compareAt: string; stock: string; threshold: string };
export type EditorProduct = {
  id?: number;
  name: string;
  slug: string;
  description: string;
  highlights: string;
  categoryId: number | null;
  brand: string;
  tags: string;
  specs: [string, string][];
  colors: Color[];
  status: "draft" | "active" | "archived";
  seoTitle: string;
  seoDescription: string;
  media: Media[];
  variants: Variant[];
};

export const emptyVariant = (): Variant => ({ sku: "", color: "", size: "", price: "", compareAt: "", stock: "0", threshold: "3" });

const toInt = (s: string) => {
  const n = Number(s.replace(/[\s,]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : NaN;
};
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function toInput(p: EditorProduct): ProductInput {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description,
    highlights: lines(p.highlights),
    categoryId: p.categoryId ?? 0,
    brand: p.brand,
    tags: p.tags.split(",").map((t) => t.trim()).filter(Boolean),
    specs: p.specs.filter(([k, v]) => k.trim() || v.trim()),
    colors: p.colors.filter((c) => c.name.trim()),
    status: p.status,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    media: p.media,
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      color: v.color || null,
      size: v.size || null,
      priceMnt: toInt(v.price),
      compareAtMnt: v.compareAt.trim() ? toInt(v.compareAt) : null,
      stock: toInt(v.stock),
      lowStockThreshold: toInt(v.threshold),
    })),
  };
}

// ─── Editor ─────────────────────────────────────────────────────────────────
export function ProductEditor({ initial, categories, imagekitEnabled }: { initial: EditorProduct; categories: { id: number; name: string }[]; imagekitEnabled: boolean }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.id));
  const [pending, start] = useTransition();
  const isNew = !initial.id;

  const set = <K extends keyof EditorProduct>(k: K, v: EditorProduct[K]) => setP((x) => ({ ...x, [k]: v }));
  const setVariant = (i: number, patch: Partial<Variant>) => set("variants", p.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const err = (k: string) => errors[k];

  const save = () =>
    start(async () => {
      setErrors({});
      try {
        const r = await saveProductAction(toInput(p));
        if (r.ok) {
          toast.success(isNew ? "Бараа нэмэгдлээ" : "Хадгалагдлаа");
          if (isNew) router.replace(`/admin/products/${r.id}`);
          else router.refresh();
          return;
        }
        const fe = "fieldErrors" in r && r.fieldErrors ? r.fieldErrors : "field" in r && r.field ? { [r.field]: r.error } : {};
        setErrors(fe);
        toast.error(r.error);
      } catch {
        toast.error("Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.");
      }
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="grid gap-6 xl:grid-cols-3"
    >
      <div className="space-y-6 xl:col-span-2">
        <Section title="Үндсэн мэдээлэл">
          <Field label="Нэр *" error={err("name")}>
            <Input
              value={p.name}
              maxLength={120}
              required
              onChange={(e) => setP((x) => ({ ...x, name: e.target.value, slug: slugTouched ? x.slug : slugify(e.target.value) }))}
            />
          </Field>
          <Field label="Slug (хаяг) *" error={err("slug")} hint={`/products/${p.slug || "…"}`}>
            <Input
              value={p.slug}
              maxLength={80}
              required
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
            />
          </Field>
          <Field label="Тайлбар" error={err("description")}>
            <Textarea value={p.description} onChange={(e) => set("description", e.target.value)} rows={6} maxLength={5000} />
          </Field>
          <div className="-mt-2 flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={!p.name.trim()}
              onClick={() => {
                const category = categories.find((c) => c.id === p.categoryId)?.name ?? "";
                set("description", draftDescription(p.name, category, p.brand, lines(p.highlights)));
                toast.message("Загвар бичвэр орууллаа (жишээ контент). Хадгалахаас өмнө засаарай.");
              }}
            >
              <Sparkles /> AI-аар бичих
            </Button>
            <span className="text-xs text-muted-foreground">жишээ контент · загвар бичвэр</span>
          </div>
          <Field label="Онцлог (мөр бүрт нэг)" error={err("highlights")}>
            <Textarea value={p.highlights} onChange={(e) => set("highlights", e.target.value)} rows={3} />
          </Field>
        </Section>

        <MediaSection media={p.media} onChange={(fn) => setP((x) => ({ ...x, media: fn(x.media) }))} error={err("media") ?? Object.entries(errors).find(([k]) => k.startsWith("media."))?.[1]} imagekitEnabled={imagekitEnabled} productName={p.name} />

        <Section
          title="Хувилбар (variant)"
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => set("variants", [...p.variants, emptyVariant()])}>
              <Plus /> Нэмэх
            </Button>
          }
        >
          {err("variants") && <p className="text-sm text-destructive">{err("variants")}</p>}
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-1 pb-2 font-medium">SKU *</th>
                  <th className="px-1 pb-2 font-medium">Өнгө</th>
                  <th className="px-1 pb-2 font-medium">Хэмжээ</th>
                  <th className="px-1 pb-2 font-medium">Үнэ ₮ *</th>
                  <th className="px-1 pb-2 font-medium">Хуучин үнэ ₮</th>
                  <th className="px-1 pb-2 font-medium">Нөөц</th>
                  <th className="px-1 pb-2 font-medium" title="Энэ тооноос бага болвол «нөөц багатай» гэж анхааруулна">
                    Босго
                  </th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {p.variants.map((v, i) => {
                  const e = (k: string) => err(`variants.${i}.${k}`);
                  return (
                    <tr key={v.id ?? `new-${i}`} className="align-top">
                      <td className="p-1">
                        <Input value={v.sku} onChange={(x) => setVariant(i, { sku: x.target.value.toUpperCase() })} aria-invalid={!!e("sku")} aria-label="SKU" className="w-32" />
                      </td>
                      <td className="p-1">
                        {p.colors.length > 0 ? (
                          <select
                            value={v.color}
                            onChange={(x) => setVariant(i, { color: x.target.value })}
                            aria-invalid={!!e("color")}
                            aria-label="Өнгө"
                            className="h-8 w-28 rounded-lg border border-input bg-transparent px-2 text-sm"
                          >
                            <option value="">—</option>
                            {p.colors.map((c) => (
                              <option key={c.name} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Input value={v.color} onChange={(x) => setVariant(i, { color: x.target.value })} aria-label="Өнгө" className="w-28" />
                        )}
                      </td>
                      <td className="p-1">
                        <Input value={v.size} onChange={(x) => setVariant(i, { size: x.target.value })} aria-invalid={!!e("size")} aria-label="Хэмжээ" className="w-20" />
                      </td>
                      <td className="p-1">
                        <Input inputMode="numeric" value={v.price} onChange={(x) => setVariant(i, { price: x.target.value })} aria-invalid={!!e("priceMnt")} aria-label="Үнэ" className="w-28" />
                      </td>
                      <td className="p-1">
                        <Input inputMode="numeric" value={v.compareAt} onChange={(x) => setVariant(i, { compareAt: x.target.value })} aria-invalid={!!e("compareAtMnt")} aria-label="Хуучин үнэ" className="w-28" />
                      </td>
                      <td className="p-1">
                        <Input inputMode="numeric" value={v.stock} onChange={(x) => setVariant(i, { stock: x.target.value })} aria-invalid={!!e("stock")} aria-label="Нөөц" className="w-20" />
                      </td>
                      <td className="p-1">
                        <Input inputMode="numeric" value={v.threshold} onChange={(x) => setVariant(i, { threshold: x.target.value })} aria-invalid={!!e("lowStockThreshold")} aria-label="Босго" className="w-16" />
                      </td>
                      <td className="p-1">
                        <Button type="button" variant="ghost" size="icon-sm" aria-label="Хувилбар устгах" disabled={p.variants.length === 1} onClick={() => set("variants", p.variants.filter((_, j) => j !== i))}>
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {p.variants.map((_, i) => {
              const msgs = Object.entries(errors).filter(([k]) => k.startsWith(`variants.${i}.`));
              return msgs.length ? (
                <p key={i} className="px-1 text-xs text-destructive">
                  {i + 1}-р мөр: {msgs.map(([, m]) => m).join(" · ")}
                </p>
              ) : null;
            })}
          </div>
          <p className="text-xs text-muted-foreground">Нөөцийг энд засвал шууд дарж бичнэ. Захиалга явагдаж байх үед «Нөөц» хуудсаар засах нь илүү найдвартай.</p>
        </Section>

        <Section
          title="Үзүүлэлт"
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => set("specs", [...p.specs, ["", ""]])}>
              <Plus /> Мөр
            </Button>
          }
        >
          {p.specs.length === 0 && <p className="text-sm text-muted-foreground">Жишээ: Материал — Царс мод</p>}
          {p.specs.map(([k, v], i) => (
            <div key={i} className="flex gap-2">
              <Input value={k} placeholder="Нэр" aria-label="Үзүүлэлтийн нэр" maxLength={60} className="w-48" onChange={(e) => set("specs", p.specs.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))} />
              <Input value={v} placeholder="Утга" aria-label="Үзүүлэлтийн утга" maxLength={200} onChange={(e) => set("specs", p.specs.map((s, j) => (j === i ? [s[0], e.target.value] : s)))} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Мөр устгах" onClick={() => set("specs", p.specs.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          {err("specs") && <p className="text-xs text-destructive">{err("specs")}</p>}
        </Section>
      </div>

      <div className="space-y-6">
        <Section title="Нийтлэх">
          <Field label="Төлөв">
            <select value={p.status} onChange={(e) => set("status", e.target.value as EditorProduct["status"])} className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
              <option value="draft">Ноорог (дэлгүүрт харагдахгүй)</option>
              <option value="active">Идэвхтэй</option>
              <option value="archived">Архив</option>
            </select>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending} className="flex-1">
              {pending ? "Хадгалж байна…" : isNew ? "Бараа нэмэх" : "Хадгалах"}
            </Button>
            {!isNew && p.status === "active" && (
              <Link href={`/products/${initial.slug}`} target="_blank" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm hover:bg-muted">
                Дэлгүүрт харах
              </Link>
            )}
          </div>
        </Section>

        <Section title="Ангилал">
          <Field label="Ангилал *" error={err("categoryId")}>
            <select
              value={p.categoryId ?? ""}
              onChange={(e) => set("categoryId", e.target.value ? Number(e.target.value) : null)}
              required
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm"
            >
              <option value="">Сонгох…</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Брэнд *" error={err("brand")}>
            <Input value={p.brand} onChange={(e) => set("brand", e.target.value)} maxLength={60} required />
          </Field>
          <Field label="Шошго (таслалаар)" error={err("tags")}>
            <Input value={p.tags} onChange={(e) => set("tags", e.target.value)} placeholder="шинэ, бэлэг" />
          </Field>
        </Section>

        <Section
          title="Өнгө"
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => set("colors", [...p.colors, { name: "", hex: "#c8b49a" }])}>
              <Plus /> Өнгө
            </Button>
          }
        >
          {p.colors.length === 0 && <p className="text-sm text-muted-foreground">Өнгөгүй бол хувилбарын өнгөний талбарт чөлөөт текст бичнэ.</p>}
          {p.colors.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type="color"
                value={c.hex}
                aria-label="Өнгөний код"
                onChange={(e) => set("colors", p.colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))}
                className="h-8 w-10 cursor-pointer rounded border border-input bg-transparent"
              />
              <Input
                value={c.name}
                placeholder="Нэр"
                aria-label="Өнгөний нэр"
                maxLength={40}
                onChange={(e) => {
                  const old = c.name;
                  const name = e.target.value;
                  setP((x) => ({
                    ...x,
                    colors: x.colors.map((y, j) => (j === i ? { ...y, name } : y)),
                    variants: x.variants.map((v) => (old && v.color === old ? { ...v, color: name } : v)),
                  }));
                }}
              />
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Өнгө устгах" onClick={() => set("colors", p.colors.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          {(err("colors") ?? Object.entries(errors).find(([k]) => k.startsWith("colors."))?.[1]) && (
            <p className="text-xs text-destructive">{err("colors") ?? Object.entries(errors).find(([k]) => k.startsWith("colors."))?.[1]}</p>
          )}
        </Section>

        <Section title="SEO">
          <Field label={`Гарчиг (${p.seoTitle.length}/70)`} error={err("seoTitle")}>
            <Input value={p.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} maxLength={70} placeholder={p.name} />
          </Field>
          <Field label={`Тайлбар (${p.seoDescription.length}/160)`} error={err("seoDescription")}>
            <Textarea value={p.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} maxLength={160} rows={3} />
          </Field>
        </Section>
      </div>
    </form>
  );
}

// ─── Media ──────────────────────────────────────────────────────────────────
function MediaSection({ media, onChange, error, imagekitEnabled, productName }: { media: Media[]; onChange: (fn: (m: Media[]) => Media[]) => void; error?: string; imagekitEnabled: boolean; productName: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [url, setUrl] = useState("");

  const add = (m: Media) => onChange((cur) => [...cur, m]);
  const move = (i: number, d: -1 | 1) =>
    onChange((cur) => {
      const j = i + d;
      if (j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  async function uploadFiles(files: FileList) {
    for (const file of Array.from(files)) {
      const isVideo = file.type.startsWith("video/");
      if (!isVideo && !file.type.startsWith("image/")) {
        toast.error(`${file.name}: зөвхөн зураг эсвэл видео`);
        continue;
      }
      if (file.size > (isVideo ? 50 : 10) * 1024 * 1024) {
        toast.error(`${file.name}: хэт том (${isVideo ? "50" : "10"}MB хүртэл)`);
        continue;
      }
      setUploading((n) => n + 1);
      try {
        const auth = await fetch("/api/imagekit/auth", { cache: "no-store" });
        if (!auth.ok) throw new Error((await auth.json().catch(() => null))?.error ?? "Нэвтрэх эрх авч чадсангүй");
        const { token, expire, signature, publicKey } = await auth.json();
        const res = await upload({ file, fileName: file.name, token, expire, signature, publicKey, folder: "/products", useUniqueFileName: true });
        if (!res.url) throw new Error("URL ирсэнгүй");
        add({ type: isVideo ? "video" : "image", url: res.url, alt: productName });
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error ? e.message : "upload амжилтгүй"}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  return (
    <Section
      title={`Зураг, видео (${media.length}/20)`}
      action={
        imagekitEnabled ? (
          <Button type="button" variant="outline" size="sm" disabled={uploading > 0 || media.length >= 20} onClick={() => fileRef.current?.click()}>
            <ImagePlus /> {uploading > 0 ? `Хуулж байна (${uploading})…` : "Файл оруулах"}
          </Button>
        ) : null
      }
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/mp4,video/webm"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) void uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {!imagekitEnabled && <p className="text-xs text-amber-700">ImageKit тохируулаагүй тул файл оруулах боломжгүй. .env.local-д ImageKit түлхүүрүүдийг нэмнэ үү. Одоохондоо URL-аар нэмж болно.</p>}
      {media.length === 0 ? (
        <p className="text-sm text-muted-foreground">Эхний зураг нь барааны үндсэн зураг болно.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {media.map((m, i) => (
            <li key={`${m.url}-${i}`} className={cn("overflow-hidden rounded-xl ring-1 ring-border", i === 0 && "ring-2 ring-caramel")}>
              <div className="relative aspect-square bg-muted">
                {m.type === "image" ? (
                  <Image src={m.url} alt={m.alt} fill sizes="200px" className="object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-muted-foreground">
                    <Video className="size-8" />
                  </div>
                )}
                {i === 0 && <span className="absolute top-2 left-2 rounded-full bg-card px-2 py-0.5 text-[11px]">Үндсэн</span>}
              </div>
              <div className="space-y-2 p-2">
                <Input value={m.alt} placeholder="Alt текст" aria-label="Alt текст" maxLength={200} onChange={(e) => {
                    const alt = e.target.value;
                    onChange((cur) => cur.map((x, j) => (j === i ? { ...x, alt } : x)));
                  }} />
                <div className="flex justify-between">
                  <div className="flex">
                    <Button type="button" variant="ghost" size="icon-xs" aria-label="Урагш" disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-xs" aria-label="Хойш" disabled={i === media.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown />
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="icon-xs" aria-label="Устгах" onClick={() => onChange((cur) => cur.filter((_, j) => j !== i))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://ik.imagekit.io/… URL-аар нэмэх" aria-label="Зургийн URL" className="pl-8" />
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!url.trim() || media.length >= 20}
          onClick={() => {
            const u = url.trim();
            add({ type: /\.(mp4|webm|mov)(\?|$)/i.test(u) ? "video" : "image", url: u, alt: productName });
            setUrl("");
          }}
        >
          Нэмэх
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </Section>
  );
}

// ─── Layout bits ────────────────────────────────────────────────────────────
function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl bg-card p-5 ring-1 ring-border">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-sans text-sm font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
      {error ? <span className="text-xs text-destructive">{error}</span> : hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

/** "Generate with AI" — MOCK (PDF §10): a fixed template, no model call. */
function draftDescription(name: string, category: string, brand: string, highlights: string[]): string {
  const hl = highlights.filter(Boolean).slice(0, 3);
  return [
    `${name} нь ${brand || "Maison"}-ийн ${category ? category.toLowerCase() + " ангиллын " : ""}өдөр тутам хэрэглэхэд зориулсан, цэвэрхэн дизайнтай бүтээгдэхүүн.`,
    hl.length ? `Онцлог: ${hl.join(", ").toLowerCase()}.` : "Чанартай материал, удаан эдэлгээтэй хийцтэй.",
    "Гэрийн аль ч өрөөнд дулаахан, тайван уур амьсгал нэмнэ.",
  ].join(" ");
}
