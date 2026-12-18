"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";

export type RoomItem = { slug: string; name: string; priceMnt: number; image: string | null };

/**
 * Scroll-driven hero: a 200svh section with a sticky viewport; scrolling fades the
 * room from day to night. Honours prefers-reduced-motion (stays on the day frame).
 */
export function HomeHero({ room }: { room: RoomItem[] }) {
  const ref = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      if (reduce.matches) return setProgress(0);
      const rect = el.getBoundingClientRect();
      const range = rect.height - window.innerHeight;
      setProgress(range > 0 ? Math.min(1, Math.max(0, -rect.top / range)) : 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    reduce.addEventListener("change", update);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reduce.removeEventListener("change", update);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const night = progress > 0.5;

  return (
    <section ref={ref} className="relative h-[200svh] motion-reduce:h-svh" aria-label="Нүүр">
      <div className="sticky top-0 h-svh overflow-hidden">
        <div className="absolute inset-0">
          <Image
            src="https://placehold.co/1920x1200/e9dfcf/6b5a48.png?text=Maison+%C2%B7+%D3%A8%D0%B4%D3%A9%D1%80"
            alt="Өдрийн гэрэлтэй зочны өрөө (placeholder)"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <Image
            src="https://placehold.co/1920x1200/2b211b/d8c3a5.png?text=Maison+%C2%B7+%D0%A8%D3%A9%D0%BD%D3%A9"
            alt=""
            fill
            sizes="100vw"
            className="object-cover"
            style={{ opacity: progress }}
          />
        </div>
        <div className="absolute inset-0 bg-linear-to-t from-black/45 via-black/10 to-transparent" />

        <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-end px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="grid items-end gap-8 lg:grid-cols-[1fr_320px]">
            <div className="max-w-2xl text-white">
              <p className="text-xs tracking-[0.25em] uppercase opacity-80">{night ? "Орой" : "Өглөө"} · Шинэ цуглуулга</p>
              <h1 className="mt-4 text-5xl leading-[1.05] sm:text-7xl">
                Удаан эдлэх, <em>дулаахан</em> эд зүйлс
              </h1>
              <p className="mt-5 max-w-md text-white/80">
                Өдрийн гэрлээс оройн бүрэнхий хүртэл гэрийг тань тохьтой болгох тавилга, гэрэлтүүлэг, нэхмэл.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/products" className={cn(buttonVariants({ size: "lg" }), "h-12 rounded-full bg-white px-7 text-foreground hover:bg-white/90")}>
                  Дэлгүүр үзэх
                </Link>
                <Link
                  href="/products?new=1"
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 rounded-full border-white/60 bg-transparent px-7 text-white hover:bg-white/10 hover:text-white")}
                >
                  Шинэ бараа
                </Link>
              </div>
            </div>

            {room.length > 0 && (
              <div className="hidden rounded-2xl bg-background/90 p-4 shadow-lg backdrop-blur lg:block">
                <p className="mb-3 text-xs tracking-[0.2em] text-muted-foreground uppercase">Энэ өрөөнд</p>
                <ul className="space-y-3">
                  {room.map((r) => (
                    <li key={r.slug}>
                      <Link href={`/products/${r.slug}`} className="flex items-center gap-3 rounded-lg hover:bg-muted">
                        <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                          {r.image && <Image src={r.image} alt="" fill sizes="48px" className="object-cover" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                        <span className="text-sm tabular-nums">{formatMnt(r.priceMnt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
