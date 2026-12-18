"use client";

import { Boxes, LayoutDashboard, Package, ReceiptText, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/admin", label: "Хянах самбар", icon: LayoutDashboard, exact: true },
  { href: "/admin/orders", label: "Захиалга", icon: ReceiptText },
  { href: "/admin/products", label: "Бараа", icon: Package },
  { href: "/admin/inventory", label: "Нөөц", icon: Boxes },
];

/** Reads the URL, so the layout renders it inside <Suspense> with <AdminNavLinks path={null} /> as fallback. */
export function AdminNav() {
  return <AdminNavLinks path={usePathname()} />;
}

export function AdminNavLinks({ path }: { path: string | null }) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon, exact }) => {
        const active = path !== null && (exact ? path === href : path === href || path.startsWith(`${href}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-full px-4 py-2 text-sm transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
      <Link href="/" className="mt-6 flex items-center gap-3 rounded-full px-4 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
        <Store className="size-4" />
        Дэлгүүр рүү
      </Link>
    </nav>
  );
}
