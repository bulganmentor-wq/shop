import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AdminNav, AdminNavLinks } from "@/components/admin/admin-nav";
import { Logo } from "@/components/shop/logo";

export const metadata: Metadata = {
  title: { template: "%s · Админ · Maison", default: "Админ · Maison" },
  robots: { index: false, follow: false },
};

/**
 * Desktop-first admin shell. It holds no data and authorises nothing: every
 * admin page, action and route calls requireAdmin() itself.
 */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-svh bg-background">
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-card px-4 py-6 lg:flex">
        <Link href="/admin" className="mb-8 px-2">
          <Logo />
          <span className="mt-1 block text-[11px] tracking-[0.2em] text-muted-foreground uppercase">Админ</span>
        </Link>
        <Suspense fallback={<AdminNavLinks path={null} />}>
          <AdminNav />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between border-b bg-card px-4 py-3 lg:hidden">
          <Link href="/admin">
            <Logo />
          </Link>
          <nav className="flex gap-3 text-sm text-muted-foreground">
            <Link href="/admin/orders">Захиалга</Link>
            <Link href="/admin/products">Бараа</Link>
            <Link href="/admin/inventory">Нөөц</Link>
          </nav>
        </div>
        {children}
      </div>
    </div>
  );
}
