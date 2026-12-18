import { ArrowRight, Gift, RotateCcw, ShieldCheck, Sparkles, Truck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { HomeHero } from "@/components/shop/home-hero";
import { ProductCard } from "@/components/shop/product-card";
import { Stars } from "@/components/shop/stars";
import { buttonVariants } from "@/components/ui/button";
import { FREE_SHIPPING_THRESHOLD_MNT, GIFT_UNDER_MNT, REFUND_DAYS } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getActiveCatalog, getCategories } from "@/server/catalog";

const BENEFITS = [
  { icon: Truck, title: "Үнэгүй хүргэлт", text: `${formatMnt(FREE_SHIPPING_THRESHOLD_MNT)}-өөс дээш захиалгад, Улаанбаатар хотод` },
  { icon: RotateCcw, title: `${REFUND_DAYS} хоногт буцаах`, text: "Хүлээн авснаас хойш буцаах хүсэлт гаргана" },
  { icon: ShieldCheck, title: "Аюулгүй төлбөр", text: "QPay-ээр, банкны аппаараа төлнө" },
  { icon: Sparkles, title: "eBarimt", text: "Төлбөр бүрд цахим баримт автоматаар" },
];

// Example content (no real customers yet) — clearly labelled on the page.
const TESTIMONIALS = [
  { quote: "Чийдэнгийн гэрэл орой өрөөг үнэхээр дулаахан болгодог. Хүргэлт ч хурдан ирсэн.", name: "Номин Б." },
  { quote: "Ноосон цамц нь загатнахгүй, зөөлөн. Хэмжээ нь яг таарсан.", name: "Тэмүүлэн Г." },
  { quote: "Ваарыг бэлэг болгож авсан. Савлагаа нь гоё, баримт ч шууд ирсэн.", name: "Сараа Д." },
];

export default async function Home() {
  const [catalog, categories] = await Promise.all([getActiveCatalog(), getCategories()]);
  const featured = catalog.filter((p) => p.position < 100).slice(0, 4);
  const room = featured.slice(0, 3).map((p) => ({ slug: p.slug, name: p.name, priceMnt: p.priceMnt, image: p.image }));
  const gifts = catalog.filter((p) => p.priceMnt < GIFT_UNDER_MNT && p.inStock).slice(0, 3);
  const catImage = (slug: string) => catalog.find((p) => p.categorySlug === slug)?.image ?? null;

  return (
    <main>
      <HomeHero room={room} />

      <section className="border-b" aria-label="Давуу тал">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-10 sm:px-6 lg:grid-cols-4">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-caramel" aria-hidden />
              <div>
                <p className="text-sm font-medium">{title}</p>
                <p className="text-xs text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="mb-10 flex items-end justify-between gap-4">
          <h2 className="text-4xl">Ангиллаар</h2>
          <Link href="/products" className="flex items-center gap-1 text-sm hover:underline">
            Бүгдийг үзэх <ArrowRight className="size-4" />
          </Link>
        </div>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {categories.map((c) => {
            const img = c.imageUrl ?? catImage(c.slug);
            return (
              <li key={c.slug}>
                <Link href={`/categories/${c.slug}`} className="group relative block aspect-4/3 overflow-hidden rounded-2xl bg-muted">
                  {img && (
                    <Image src={img} alt="" fill sizes="(min-width: 768px) 33vw, 50vw" className="object-cover transition duration-500 group-hover:scale-[1.03]" />
                  )}
                  <span className="absolute inset-0 bg-linear-to-t from-black/50 to-transparent" />
                  <span className="absolute bottom-4 left-4 font-serif text-xl text-white sm:text-2xl">{c.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {featured.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
          <h2 className="mb-10 text-4xl">Онцлох бараа</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4">
            {featured.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      <section className="bg-secondary">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="flex items-center gap-2 text-xs tracking-[0.2em] text-muted-foreground uppercase">
              <Gift className="size-4" /> Бэлгийн сонголт
            </p>
            <h2 className="mt-4 text-4xl sm:text-5xl">{formatMnt(GIFT_UNDER_MNT)}-өөс доош бэлэг</h2>
            <p className="mt-4 max-w-md text-muted-foreground">Ойр дотны хүндээ өдөр тутам хэрэглэх, удаан эдлэх эд зүйл бэлэглээрэй.</p>
            <Link href={`/products?under=${GIFT_UNDER_MNT}`} className={cn(buttonVariants({ size: "lg" }), "mt-8 h-12 rounded-full px-7")}>
              Бэлэг сонгох
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {gifts.map((p) => (
              <Link key={p.id} href={`/products/${p.slug}`} className="group">
                <div className="relative aspect-4/5 overflow-hidden rounded-2xl bg-muted">
                  {p.image && <Image src={p.image} alt={p.name} fill sizes="20vw" className="object-cover transition group-hover:scale-[1.03]" />}
                </div>
                <p className="mt-2 truncate text-xs">{p.name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{formatMnt(p.priceMnt)}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 rounded-3xl border p-8 sm:p-12 lg:grid-cols-[1fr_1.2fr] lg:items-center">
          <div>
            <p className="flex items-center gap-2 text-xs tracking-[0.2em] text-muted-foreground uppercase">
              <Sparkles className="size-4" /> AI стилист
            </p>
            <h2 className="mt-4 text-4xl">Өрөөндөө юу тохирохыг асуу</h2>
            <p className="mt-4 text-muted-foreground">Өрөөнийхөө хэв маяг, төсвөө хэлэхэд стилист тохирох барааг санал болгоно.</p>
            <Link href="/?stylist=1" scroll={false} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-8 h-12 rounded-full px-7")}>
              Стилистээс асуух
            </Link>
          </div>
          <div className="space-y-3 text-sm" aria-hidden>
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-sm bg-foreground px-4 py-2.5 text-background">
              Жижиг зочны өрөөнд дулаахан гэрэл хэрэгтэй, 500,000₮ хүртэл.
            </p>
            <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5">
              Нугалаастай маалинган чийдэн (245,000₮) болон Вафль ноосон нөмрөг (189,000₮) хамтдаа 434,000₮ — сарнисан гэрэл, зөөлөн бүтэц.
            </p>
            <p className="text-xs text-muted-foreground">жишээ контент</p>
          </div>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <div className="mb-10 flex items-end justify-between gap-4">
            <h2 className="text-4xl">Худалдан авагчид</h2>
            <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">жишээ контент</span>
          </div>
          <ul className="grid gap-6 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <li key={t.name} className="rounded-2xl bg-card p-6 ring-1 ring-border">
                <Stars value={5} />
                <blockquote className="mt-4 font-serif text-lg leading-snug">“{t.quote}”</blockquote>
                <p className="mt-4 text-xs text-muted-foreground">{t.name}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
