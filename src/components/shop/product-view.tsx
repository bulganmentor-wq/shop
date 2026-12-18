"use client";

import { Minus, Plus, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { MAX_LINE_QTY } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductDetail } from "@/server/catalog";
import { addLine } from "./cart";
import { CompareButton, WishlistButton } from "./saved";

type Media = ProductDetail["media"][number];

/** Plays HLS (.m3u8) via hls.js where needed, with an mp4 fallback (ImageKit `ik-master.m3u8` / plain url). */
function ProductVideo({ src, poster, alt }: { src: string; poster?: string; alt: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const isHls = src.includes(".m3u8");
    if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;
      return;
    }
    let destroyed = false;
    let hls: { destroy(): void } | undefined;
    import("hls.js").then(({ default: Hls }) => {
      if (destroyed) return;
      if (Hls.isSupported()) {
        const h = new Hls();
        h.loadSource(src);
        h.attachMedia(video);
        hls = h;
      } else {
        video.src = src.replace(/\/ik-master\.m3u8.*$/, "");
      }
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [src]);
  return (
    <video ref={ref} poster={poster} aria-label={alt} className="size-full object-cover" muted loop playsInline autoPlay controls />
  );
}

export function ProductView({
  product,
  header,
  children,
}: {
  product: ProductDetail;
  header?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const colors = product.colors;
  const sizes = useMemo(
    () => [...new Set(product.variants.map((v) => v.size).filter((s): s is string => Boolean(s)))],
    [product.variants],
  );
  const [color, setColor] = useState<string | null>(colors[0]?.name ?? null);
  const [size, setSize] = useState<string | null>(null);
  const [sizeError, setSizeError] = useState(false);
  const [qty, setQty] = useState(1);
  const [active, setActive] = useState(0);
  const [adding, startAdding] = useTransition();

  const colorImage = colors.find((c) => c.name === color)?.image;
  const media: Media[] = useMemo(() => {
    const base = product.media.length ? product.media : [];
    return colorImage ? [{ type: "image", url: colorImage, alt: `${product.name} — ${color}` }, ...base] : base;
  }, [product.media, product.name, colorImage, color]);

  const matching = product.variants.filter((v) => (color ? v.color === color : true) && (size ? v.size === size : true));
  const variant = sizes.length > 0 ? (size ? matching[0] : undefined) : matching[0];
  const price = variant?.priceMnt ?? Math.min(...matching.map((v) => v.priceMnt), ...product.variants.map((v) => v.priceMnt));
  const compare = variant?.compareAtMnt ?? null;
  const stockFor = (s: string) => product.variants.find((v) => v.size === s && (!color || v.color === color))?.stock ?? 0;
  const soldOut = variant ? variant.stock === 0 : matching.every((v) => v.stock === 0);
  const lowStock = variant && variant.stock > 0 && variant.stock <= variant.lowStockThreshold;

  function addToCart() {
    if (sizes.length > 0 && !size) {
      setSizeError(true);
      return;
    }
    if (!variant || variant.stock === 0) return;
    startAdding(async () => {
      if (await addLine(variant.id, qty)) setQty(1);
    });
  }

  const current = media[Math.min(active, Math.max(media.length - 1, 0))];

  return (
    <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
      {/* Gallery */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        {media.length > 1 && (
          <div className="flex gap-2 sm:flex-col" role="tablist" aria-label="Зургууд">
            {media.map((m, i) => (
              <button
                key={`${m.url}-${i}`}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={m.alt || `Зураг ${i + 1}`}
                onClick={() => setActive(i)}
                className={cn(
                  "relative aspect-4/5 w-16 overflow-hidden rounded-lg bg-muted ring-offset-2 ring-offset-background",
                  i === active && "ring-2 ring-foreground",
                )}
              >
                {m.type === "image" ? (
                  <Image src={m.url} alt="" fill sizes="64px" className="object-cover" />
                ) : (
                  <span className="flex size-full items-center justify-center text-[10px]">Видео</span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="relative aspect-4/5 flex-1 overflow-hidden rounded-2xl bg-muted">
          {current?.type === "video" ? (
            <ProductVideo src={current.url} alt={current.alt} poster={media.find((m) => m.type === "image")?.url} />
          ) : current ? (
            <Image src={current.url} alt={current.alt} fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
          ) : null}
        </div>
      </div>

      {/* Buy box */}
      <div className="space-y-7">
        {header}
        <div className="flex items-baseline gap-3">
          <span className="text-2xl tabular-nums">{formatMnt(price)}</span>
          {compare && compare > price && <span className="text-muted-foreground tabular-nums line-through">{formatMnt(compare)}</span>}
        </div>

        {colors.length > 0 && (
          <fieldset>
            <legend className="mb-3 text-sm">
              Өнгө: <span className="text-muted-foreground">{color}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {colors.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  aria-pressed={color === c.name}
                  aria-label={c.name}
                  title={c.name}
                  onClick={() => {
                    setColor(c.name);
                    setActive(0);
                  }}
                  className={cn(
                    "size-9 rounded-full border border-black/10 ring-offset-2 ring-offset-background transition",
                    color === c.name && "ring-2 ring-foreground",
                  )}
                  style={{ background: c.hex }}
                />
              ))}
            </div>
          </fieldset>
        )}

        {sizes.length > 0 && (
          <fieldset aria-describedby={sizeError ? "size-error" : undefined}>
            <legend className="mb-3 text-sm">Хэмжээ</legend>
            <div className="flex flex-wrap gap-2">
              {sizes.map((s) => {
                const out = stockFor(s) === 0;
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={size === s}
                    disabled={out}
                    onClick={() => {
                      setSize(s);
                      setSizeError(false);
                    }}
                    className={cn(
                      "h-10 min-w-12 rounded-full border px-4 text-sm transition hover:border-foreground disabled:cursor-not-allowed disabled:text-muted-foreground disabled:line-through disabled:hover:border-border",
                      size === s && "border-foreground bg-foreground text-background",
                    )}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            {sizeError && (
              <p id="size-error" role="alert" className="mt-2 text-sm text-destructive">
                Хэмжээгээ сонгоно уу.
              </p>
            )}
          </fieldset>
        )}

        <div className="flex gap-3">
          <div className="flex h-12 items-center rounded-full border" aria-label="Тоо ширхэг">
            <button
              type="button"
              aria-label="Хасах"
              className="flex size-12 items-center justify-center disabled:opacity-40"
              disabled={qty <= 1}
              onClick={() => setQty((q) => Math.max(1, q - 1))}
            >
              <Minus className="size-4" />
            </button>
            <span className="w-6 text-center tabular-nums" aria-live="polite">
              {qty}
            </span>
            <button
              type="button"
              aria-label="Нэмэх"
              className="flex size-12 items-center justify-center disabled:opacity-40"
              disabled={qty >= Math.min(MAX_LINE_QTY, variant?.stock ?? MAX_LINE_QTY)}
              onClick={() => setQty((q) => Math.min(MAX_LINE_QTY, q + 1))}
            >
              <Plus className="size-4" />
            </button>
          </div>
          <Button size="lg" className="h-12 flex-1 rounded-full text-sm" disabled={soldOut || adding} onClick={addToCart}>
            {soldOut ? "Дууссан" : adding ? "Нэмж байна…" : `Сагсанд нэмэх · ${formatMnt(price * qty)}`}
          </Button>
        </div>
        {lowStock && <p className="text-sm text-caramel">Зөвхөн {variant!.stock} ширхэг үлдлээ</p>}
        <div className="flex gap-3">
          <WishlistButton productId={product.id} name={product.name} variant="full" />
          <CompareButton productId={product.id} name={product.name} variant="full" />
        </div>

        <Link
          href={`?stylist=1&ask=${encodeURIComponent(`«${product.name}»-ийн талаар зөвлөгөө өгөөч`)}`}
          scroll={false}
          className="flex items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          <Sparkles className="size-4" /> Стилистээс асуух
        </Link>
        {children}
      </div>
    </div>
  );
}
