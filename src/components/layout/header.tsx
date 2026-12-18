import { Heart } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { CartButton, CartHydrator } from "@/components/shop/cart";
import { Logo } from "@/components/shop/logo";
import { WishlistHydrator } from "@/components/shop/saved";
import { getSessionUser } from "@/lib/auth/guards";
import { getCart } from "@/server/cart";
import { getActiveCatalog, getCategories } from "@/server/catalog";
import { getWishlistIds } from "@/server/wishlist";
import { AccountMenu } from "./account-menu";
import { MobileMenu, MobileSearch } from "./mobile-nav";
import { MAIN_NAV } from "./nav";
import { SearchBox, type SearchProduct } from "./search-box";

async function HeaderUser() {
  const user = await getSessionUser();
  return <AccountMenu user={user ? { name: user.name, email: user.email, isAdmin: user.isAdmin } : null} />;
}

/** Per-request session data (cart, wishlist) → client store. Streams after the static shell. */
async function SessionData() {
  const [user, cart, wishlist] = await Promise.all([getSessionUser(), getCart(), getWishlistIds()]);
  return (
    <>
      <CartHydrator cart={cart} />
      <WishlistHydrator ids={wishlist} signedIn={Boolean(user)} />
    </>
  );
}

export async function Header() {
  const [catalog, categories] = await Promise.all([getActiveCatalog(), getCategories()]);
  const searchProducts: SearchProduct[] = catalog.map((p) => ({
    slug: p.slug,
    name: p.name,
    categoryName: p.categoryName,
    priceMnt: p.priceMnt,
    image: p.image,
    tags: p.tags,
  }));
  const searchCategories = categories.map((c) => ({ slug: c.slug, name: c.name }));

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md supports-backdrop-filter:bg-background/65">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6">
        <MobileMenu categories={searchCategories} />
        <Link href="/" aria-label="Maison нүүр хуудас" className="shrink-0">
          <Logo />
        </Link>
        <nav aria-label="Үндсэн цэс" className="hidden items-center gap-1 lg:flex">
          {MAIN_NAV.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <SearchBox products={searchProducts} categories={searchCategories} className="ml-auto hidden w-full max-w-xs md:block" />
        <div className="ml-auto flex items-center md:ml-2">
          <MobileSearch products={searchProducts} categories={searchCategories} />
          <Button variant="ghost" size="icon" aria-label="Хүслийн жагсаалт" nativeButton={false} render={<Link href="/wishlist" />}>
            <Heart className="size-5" />
          </Button>
          <Suspense fallback={<div className="size-8" />}>
            <HeaderUser />
          </Suspense>
          <CartButton />
          <Suspense fallback={null}>
            <SessionData />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
