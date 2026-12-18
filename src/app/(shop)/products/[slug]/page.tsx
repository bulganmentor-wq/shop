import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductCard } from "@/components/shop/product-card";
import { ProductView } from "@/components/shop/product-view";
import { Stars } from "@/components/shop/stars";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { DELIVERY, FREE_SHIPPING_THRESHOLD_MNT, REFUND_DAYS, STORE_NAME } from "@/lib/constants";
import { formatDateMn, formatMnt } from "@/lib/format";
import { getActiveCatalog, getProduct, getProductReviews, similarTo } from "@/server/catalog";

export async function generateStaticParams() {
  const items = await getActiveCatalog();
  return items.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProduct(slug);
  if (!p) return { title: "Бараа олдсонгүй" };
  const image = p.media.find((m) => m.type === "image")?.url;
  const description = p.seoDescription ?? p.description.slice(0, 155);
  return {
    title: p.seoTitle ?? p.name,
    description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { title: `${p.name} · ${STORE_NAME}`, description, images: image ? [{ url: image }] : undefined, type: "website" },
  };
}

export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <Suspense fallback={<ProductSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

function ProductSkeleton() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 h-3 w-40 animate-pulse rounded bg-muted" />
      <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div className="aspect-4/5 animate-pulse rounded-2xl bg-muted" />
        <div className="space-y-4">
          <div className="h-3 w-24 animate-pulse rounded bg-muted" />
          <div className="h-10 w-3/4 animate-pulse rounded-lg bg-muted" />
          <div className="h-8 w-32 animate-pulse rounded-lg bg-muted" />
          <div className="h-12 w-full animate-pulse rounded-full bg-muted" />
        </div>
      </div>
    </main>
  );
}

async function ProductContent({ params }: Pick<PageProps<"/products/[slug]">, "params">) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const [reviews, catalog] = await Promise.all([getProductReviews(product.id), getActiveCatalog()]);
  const similar = similarTo(catalog, { id: product.id, categorySlug: product.category.slug });
  const total = Object.values(reviews.distribution).reduce((a, b) => a + b, 0);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <nav aria-label="Замын мөр" className="mb-6 text-xs text-muted-foreground">
        <Link href="/products" className="hover:text-foreground">
          Бүх бараа
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/categories/${product.category.slug}`} className="hover:text-foreground">
          {product.category.name}
        </Link>
      </nav>

      <ProductView
        product={product}
        header={
          <div className="space-y-3">
            <p className="text-xs tracking-[0.2em] text-muted-foreground uppercase">{product.brand}</p>
            <h1 className="text-3xl leading-tight sm:text-4xl">{product.name}</h1>
            {product.ratingCount > 0 && (
              <a href="#reviews" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <Stars value={product.ratingAvg} /> {product.ratingAvg.toFixed(1)} · {product.ratingCount} сэтгэгдэл
              </a>
            )}
          </div>
        }
      >
        <Accordion defaultValue={["details"]} className="border-t">
          <AccordionItem value="details">
            <AccordionTrigger className="py-4">Дэлгэрэнгүй</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">
              <p>{product.description}</p>
              {product.highlights.length > 0 && (
                <ul className="list-disc space-y-1 pl-5">
                  {product.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              )}
            </AccordionContent>
          </AccordionItem>
          {product.specs.length > 0 && (
            <AccordionItem value="specs">
              <AccordionTrigger className="py-4">Үзүүлэлт</AccordionTrigger>
              <AccordionContent>
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
                  {product.specs.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </AccordionContent>
            </AccordionItem>
          )}
          <AccordionItem value="shipping">
            <AccordionTrigger className="py-4">Хүргэлт ба буцаалт</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">
              <p>
                Зөвхөн Улаанбаатар хотод хүргэнэ. {DELIVERY.standard.label} {formatMnt(DELIVERY.standard.priceMnt)} (
                {DELIVERY.standard.eta}), {DELIVERY.express.label.toLowerCase()} {formatMnt(DELIVERY.express.priceMnt)} (
                {DELIVERY.express.eta}). {formatMnt(FREE_SHIPPING_THRESHOLD_MNT)}-өөс дээш захиалгад үнэгүй.
              </p>
              <p>
                Хүлээн авснаас хойш {REFUND_DAYS} хоногийн дотор буцаах хүсэлт гаргаж болно.{" "}
                <Link href="/legal/shipping-returns">Дэлгэрэнгүй</Link>
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </ProductView>

      {/* Reviews */}
      <section id="reviews" className="mt-24 scroll-mt-24 border-t pt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-3xl">Сэтгэгдэл</h2>
          <p className="text-sm text-muted-foreground">
            Худалдан авсан бол{" "}
            <Link href="/account/orders" className="underline hover:text-foreground">
              хүргэгдсэн захиалгаасаа
            </Link>{" "}
            сэтгэгдэл бичээрэй.
          </p>
        </div>
        {total === 0 ? (
          <p className="mt-4 text-muted-foreground">Одоогоор сэтгэгдэл алга.</p>
        ) : (
          <div className="mt-8 grid gap-12 lg:grid-cols-[280px_1fr]">
            <div className="space-y-6">
              <div>
                <div className="font-serif text-5xl">{product.ratingAvg.toFixed(1)}</div>
                <Stars value={product.ratingAvg} className="mt-2" />
                <p className="mt-1 text-sm text-muted-foreground">{total} сэтгэгдэл</p>
              </div>
              <ul className="space-y-1.5" aria-label="Үнэлгээний тархалт">
                {([5, 4, 3, 2, 1] as const).map((r) => {
                  const n = reviews.distribution[r];
                  return (
                    <li key={r} className="flex items-center gap-3 text-xs">
                      <span className="w-3 tabular-nums">{r}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full bg-foreground" style={{ width: `${(n / total) * 100}%` }} />
                      </span>
                      <span className="w-6 text-right text-muted-foreground tabular-nums">{n}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="rounded-2xl bg-muted p-4 text-sm">
                <p className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Сэтгэгдлийн товчоо</span>
                  <span className="rounded-full bg-background px-2 py-0.5">жишээ контент</span>
                </p>
                <p>
                  Худалдан авагчид {product.highlights.slice(0, 2).join(", ").toLowerCase() || "чанар"}-ыг онцолж, ихэнх нь
                  дахин авна гэжээ.
                </p>
              </div>
            </div>
            <ul className="divide-y">
              {reviews.items.map((r) => (
                <li key={r.id} className="py-6 first:pt-0">
                  <div className="flex items-center justify-between gap-4">
                    <Stars value={r.rating} />
                    <time className="text-xs text-muted-foreground" dateTime={r.createdAt}>
                      {formatDateMn(r.createdAt)}
                    </time>
                  </div>
                  <p className="mt-3 font-medium">{r.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{r.body}</p>
                  <p className="mt-3 text-xs text-muted-foreground">{r.authorName}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {similar.length > 0 && (
        <section className="mt-24 border-t pt-12">
          <h2 className="mb-8 text-3xl">Төстэй бараа</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4">
            {similar.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
