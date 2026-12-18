import Image from "next/image";
import Link from "next/link";
import type { CatalogItem } from "@/server/catalog";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CardActions } from "./saved";
import { Stars } from "./stars";

/** Storefront card: aspect 4/5, rounded-2xl, hover image, price, rating, swatches (PDF §7). */
export function ProductCard({
  product,
  priority,
  actions,
  className,
}: {
  product: CatalogItem;
  priority?: boolean;
  /** Overrides the default wishlist/compare toggles (pass null to hide). */
  actions?: React.ReactNode;
  className?: string;
}) {
  const onSale = product.compareAtMnt != null && product.compareAtMnt > product.priceMnt;
  return (
    <article className={cn("group relative", className)}>
      <Link href={`/products/${product.slug}`} className="block">
        <div className="relative aspect-4/5 overflow-hidden rounded-2xl bg-muted">
          {product.image && (
            <Image
              src={product.image}
              alt={product.name}
              fill
              priority={priority}
              sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
              className={cn(
                "object-cover transition duration-500",
                product.hoverImage ? "group-hover:opacity-0" : "group-hover:scale-[1.03]",
              )}
            />
          )}
          {product.hoverImage && (
            <Image
              src={product.hoverImage}
              alt=""
              fill
              sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
              className="object-cover opacity-0 transition duration-500 group-hover:opacity-100"
            />
          )}
          <div className="absolute top-3 left-3 flex gap-1.5">
            {!product.inStock && <Badge>Дууссан</Badge>}
            {onSale && product.inStock && <Badge tone="caramel">Хямдрал</Badge>}
          </div>
        </div>
        <div className="mt-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-sans text-sm font-medium">{product.name}</h3>
            <p className="text-xs text-muted-foreground">{product.categoryName}</p>
          </div>
          <div className="text-right text-sm tabular-nums">
            <div>{formatMnt(product.priceMnt)}</div>
            {onSale && <div className="text-xs text-muted-foreground line-through">{formatMnt(product.compareAtMnt!)}</div>}
          </div>
        </div>
        <div className="mt-1.5 flex items-center justify-between">
          {product.ratingCount > 0 ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Stars value={product.ratingAvg} size="size-3" /> {product.ratingAvg.toFixed(1)} ({product.ratingCount})
            </span>
          ) : (
            <span />
          )}
          {product.colors.length > 1 && (
            <span className="flex gap-1" aria-label={`${product.colors.length} өнгө`}>
              {product.colors.slice(0, 4).map((c) => (
                <span key={c.name} className="size-3 rounded-full border border-black/10" style={{ background: c.hex }} title={c.name} />
              ))}
            </span>
          )}
        </div>
      </Link>
      {actions !== null && (
        <div className="absolute top-3 right-3 flex flex-col gap-2">{actions ?? <CardActions productId={product.id} name={product.name} />}</div>
      )}
    </article>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "caramel" }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur",
        tone === "caramel" ? "bg-caramel/90 text-white" : "bg-background/85 text-foreground",
      )}
    >
      {children}
    </span>
  );
}

export function ProductGrid({ products, priorityCount = 0 }: { products: CatalogItem[]; priorityCount?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-3">
      {products.map((p, i) => (
        <ProductCard key={p.id} product={p} priority={i < priorityCount} />
      ))}
    </div>
  );
}
