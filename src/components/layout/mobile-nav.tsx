"use client";

import { Menu, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Logo } from "@/components/shop/logo";
import { MAIN_NAV } from "./nav";
import { SearchBox, type SearchCategory, type SearchProduct } from "./search-box";

export function MobileMenu({ categories }: { categories: SearchCategory[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Цэс" />}>
        <Menu className="size-5" />
      </SheetTrigger>
      <SheetContent side="left" className="w-80">
        <SheetHeader>
          <SheetTitle>
            <Logo />
          </SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-1 px-4" aria-label="Үндсэн цэс">
          {MAIN_NAV.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-2.5 text-base hover:bg-muted">
              {l.label}
            </Link>
          ))}
          <div className="mt-4 px-3 text-xs font-medium text-muted-foreground">Ангилал</div>
          {categories.map((c) => (
            <Link
              key={c.slug}
              href={`/categories/${c.slug}`}
              onClick={() => setOpen(false)}
              className="rounded-xl px-3 py-2 text-sm hover:bg-muted"
            >
              {c.name}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

export function MobileSearch({ products, categories }: { products: SearchProduct[]; categories: SearchCategory[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Хайх" />}>
        <Search className="size-5" />
      </SheetTrigger>
      <SheetContent side="top" className="p-4 pt-12">
        <SheetTitle className="sr-only">Хайх</SheetTitle>
        <SearchBox products={products} categories={categories} autoFocus onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
