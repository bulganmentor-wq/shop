"use client";

import { Camera, Search, Sparkles, TrendingUp } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { POPULAR_SEARCHES } from "./nav";

export type SearchProduct = { slug: string; name: string; categoryName: string; priceMnt: number; image: string | null; tags: string[] };
export type SearchCategory = { slug: string; name: string };

type Option =
  | { kind: "product"; key: string; href: string; product: SearchProduct }
  | { kind: "category"; key: string; href: string; label: string }
  | { kind: "popular"; key: string; href: string; label: string }
  | { kind: "action"; key: string; href: string; label: string; icon: "camera" | "stylist" };

const norm = (s: string) => s.toLowerCase().normalize("NFC");

/**
 * Header combobox with live suggestions from the (cached) active catalog passed
 * from the server. Enter submits a full search to /products?q=.
 */
export function SearchBox({
  products,
  categories,
  onNavigate,
  autoFocus,
  className,
}: {
  products: SearchProduct[];
  categories: SearchCategory[];
  onNavigate?: () => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const options = useMemo<Option[]>(() => {
    const t = norm(q.trim());
    const actions: Option[] = [
      { kind: "action", key: "visual", href: "/search/visual", label: "Зургаар хайх", icon: "camera" },
      { kind: "action", key: "stylist", href: "?stylist=1", label: "AI стилистээс асуух", icon: "stylist" },
    ];
    if (!t) {
      return [
        ...POPULAR_SEARCHES.map<Option>((label) => ({
          kind: "popular",
          key: `pop-${label}`,
          href: `/products?q=${encodeURIComponent(label)}`,
          label,
        })),
        ...actions,
      ];
    }
    const prods = products
      .filter((p) => norm(p.name).includes(t) || norm(p.categoryName).includes(t) || p.tags.some((tag) => norm(tag).includes(t)))
      .slice(0, 5)
      .map<Option>((p) => ({ kind: "product", key: `p-${p.slug}`, href: `/products/${p.slug}`, product: p }));
    const cats = categories
      .filter((c) => norm(c.name).includes(t))
      .slice(0, 3)
      .map<Option>((c) => ({ kind: "category", key: `c-${c.slug}`, href: `/categories/${c.slug}`, label: c.name }));
    const pops = POPULAR_SEARCHES.filter((p) => norm(p).includes(t) && norm(p) !== t)
      .slice(0, 3)
      .map<Option>((label) => ({ kind: "popular", key: `pop-${label}`, href: `/products?q=${encodeURIComponent(label)}`, label }));
    return [...prods, ...cats, ...pops, ...actions];
  }, [q, products, categories]);

  function go(href: string) {
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    onNavigate?.();
    router.push(href);
  }

  function submit() {
    const term = q.trim();
    if (active >= 0 && options[active]) return go(options[active].href);
    if (term) go(`/products?q=${encodeURIComponent(term)}`);
  }

  const showPanel = open && options.length > 0;
  const firstProductIdx = options.findIndex((o) => o.kind === "product");
  const firstCategoryIdx = options.findIndex((o) => o.kind === "category");
  const firstPopularIdx = options.findIndex((o) => o.kind === "popular");

  return (
    <div className={cn("relative", className)}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor={`${listId}-input`} className="sr-only">
          Бараа хайх
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="Бараа, ангилал хайх…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(i + 1, options.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, -1));
            } else if (e.key === "Escape") {
              setOpen(false);
              setActive(-1);
            }
          }}
          className="h-10 w-full rounded-full border border-input bg-card pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
        />
      </form>

      {showPanel && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Хайлтын санал"
          className="absolute top-12 right-0 left-0 z-50 max-h-[70vh] overflow-auto rounded-2xl border bg-popover p-2 shadow-xl"
        >
          {options.map((o, i) => (
            <li key={o.key} role="presentation">
              {i === firstProductIdx && <GroupLabel>Бараа</GroupLabel>}
              {i === firstCategoryIdx && <GroupLabel>Ангилал</GroupLabel>}
              {i === firstPopularIdx && <GroupLabel>{q.trim() ? "Санал болгох" : "Түгээмэл хайлт"}</GroupLabel>}
              {o.kind === "action" && options[i - 1]?.kind !== "action" && <div className="my-1 border-t" />}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(o.href)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm",
                  i === active && "bg-muted",
                )}
              >
                {o.kind === "product" ? (
                  <>
                    <div className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {o.product.image && <Image src={o.product.image} alt="" fill sizes="40px" className="object-cover" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{o.product.name}</div>
                      <div className="text-xs text-muted-foreground">{o.product.categoryName}</div>
                    </div>
                    <div className="text-xs tabular-nums">{formatMnt(o.product.priceMnt)}</div>
                  </>
                ) : o.kind === "action" ? (
                  <>
                    {o.icon === "camera" ? <Camera className="size-4 text-caramel" /> : <Sparkles className="size-4 text-caramel" />}
                    {o.label}
                  </>
                ) : (
                  <>
                    {o.kind === "popular" ? <TrendingUp className="size-4 text-muted-foreground" /> : <Search className="size-4 text-muted-foreground" />}
                    {o.label}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{children}</div>;
}
