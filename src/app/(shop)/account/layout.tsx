import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountNav, AccountNavFallback } from "@/components/account/account-nav";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Account shell: left nav. Authorisation happens in each page (requireUser), not here. */
export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[200px_1fr] md:py-12">
      <aside className="md:sticky md:top-24 md:self-start">
        <Suspense fallback={<AccountNavFallback />}>
          <AccountNav />
        </Suspense>
      </aside>
      <main className="min-w-0">{children}</main>
    </div>
  );
}
