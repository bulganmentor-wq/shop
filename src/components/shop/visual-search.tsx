"use client";

import { ImageUp, ScanSearch } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CatalogItem } from "@/server/catalog";
import { cn } from "@/lib/utils";
import { ProductCard } from "./product-card";

/**
 * Visual search — MOCK (PDF §10: the reference app returns canned results).
 * The picture never leaves the browser: it is shown from an object URL and
 * nothing is analysed. Results are picked deterministically from the catalog.
 */

const TRAIT_SETS = [
  ["Байгалийн мод", "Дулаан шаргал өнгө", "Минимал хэв маяг", "Зөөлөн гэрэлтүүлэг"],
  ["Керамик бүтэц", "Шороон өнгө", "Гар урлал", "Wabi-sabi"],
  ["Ноос, нэхмэл", "Цөцгий өнгө", "Тухтай орчин", "Давхарласан бүтэц"],
];
const MATCHES = [94, 89, 83, 77];

type Picked = { src: string; seed: number };

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function VisualSearch({ catalog }: { catalog: CatalogItem[] }) {
  const samples = catalog.filter((p) => p.image).slice(0, 3);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [phase, setPhase] = useState<"idle" | "scanning" | "done">("idle");
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  useEffect(() => {
    if (phase !== "scanning") return;
    const id = setTimeout(() => setPhase("done"), 1800);
    return () => clearTimeout(id);
  }, [phase]);

  const start = (p: Picked) => {
    setPicked(p);
    setPhase("scanning");
  };
  const fromFile = (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(f);
    start({ src: urlRef.current, seed: hash(`${f.name}:${f.size}`) });
  };

  const traits = picked ? TRAIT_SETS[picked.seed % TRAIT_SETS.length]! : [];
  const results = picked && catalog.length ? Array.from({ length: Math.min(4, catalog.length) }, (_, i) => catalog[(picked.seed + i * 5) % catalog.length]!) : [];
  const unique = results.filter((p, i) => results.findIndex((q) => q.id === p.id) === i);

  return (
    <div className="mt-8 space-y-10">
      <p className="inline-flex rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
        жишээ контент · зургийг шинжилдэггүй, серверт илгээдэггүй
      </p>

      <div className="grid gap-6 md:grid-cols-[1fr_280px]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            fromFile(e.dataTransfer.files[0]);
          }}
          className={cn(
            "relative flex aspect-4/3 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-card transition",
            drag ? "border-foreground bg-muted" : "border-border",
          )}
        >
          {picked ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- local object URL / placeholder, nothing to optimise */}
              <img src={picked.src} alt="Таны оруулсан зураг" className="size-full object-cover" />
              {phase === "scanning" && (
                <div className="absolute inset-0 bg-background/20">
                  <div className="absolute inset-x-0 h-1/3 animate-[scan_1.8s_ease-in-out] bg-linear-to-b from-transparent via-caramel/40 to-transparent" />
                  <p className="absolute inset-x-0 bottom-4 text-center text-sm font-medium text-white drop-shadow">Зургийг уншиж байна…</p>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3 p-6 text-center">
              <ImageUp className="mx-auto size-10 text-muted-foreground" />
              <p className="text-sm">Зургаа энд чирж оруулна уу</p>
              <Button variant="outline" className="rounded-full" onClick={() => inputRef.current?.click()}>
                Зураг сонгох
              </Button>
            </div>
          )}
          <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => fromFile(e.target.files?.[0])} aria-label="Зураг сонгох" />
        </div>

        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Эсвэл жишээ зургаас сонгоно уу:</p>
          <div className="grid grid-cols-3 gap-2 md:grid-cols-1">
            {samples.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => start({ src: p.image!, seed: i })}
                className="relative aspect-4/3 overflow-hidden rounded-xl bg-muted ring-offset-2 hover:ring-2 hover:ring-ring"
                aria-label={`Жишээ зураг ${i + 1}`}
              >
                <Image src={p.image!} alt="" fill sizes="280px" className="object-cover" />
              </button>
            ))}
          </div>
          {picked && (
            <Button variant="ghost" className="w-full rounded-full" onClick={() => inputRef.current?.click()}>
              Өөр зураг оруулах
            </Button>
          )}
        </div>
      </div>

      {phase === "done" && (
        <section className="space-y-6">
          <div>
            <h2 className="flex items-center gap-2 text-2xl">
              <ScanSearch className="size-5" /> Илэрсэн шинжүүд
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {traits.map((t) => (
                <li key={t} className="rounded-full bg-secondary px-3 py-1 text-sm">
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4">
            {unique.map((p, i) => (
              <div key={p.id} className="space-y-2">
                <p className="text-xs text-muted-foreground">Тохирол {MATCHES[i]}%</p>
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
