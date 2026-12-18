"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/account", label: "Тойм", exact: true },
  { href: "/account/orders", label: "Захиалгууд", exact: false },
  { href: "/wishlist", label: "Хүслийн жагсаалт", exact: true },
];

export function AccountNav() {
  const path = usePathname();
  return <NavList active={(href, exact) => (exact ? path === href : path.startsWith(href))} />;
}

/** Static fallback (no active state) while the pathname is not yet known. */
export function AccountNavFallback() {
  return <NavList active={() => false} />;
}

function NavList({ active }: { active: (href: string, exact: boolean) => boolean }) {
  return (
    <nav aria-label="Бүртгэлийн цэс" className="flex gap-2 overflow-x-auto md:flex-col">
      {LINKS.map((l) => {
        const on = active(l.href, l.exact);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2 text-sm whitespace-nowrap transition-colors",
              on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
