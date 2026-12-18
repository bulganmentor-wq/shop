import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Админ", robots: { index: false, follow: false } };

// Phase 2 shell; the dashboard arrives in phase 6.
export default async function AdminPage() {
  const admin = await requireAdmin();
  return (
    <main className="p-8">
      <h1 className="text-3xl italic">Хянах самбар</h1>
      <p className="mt-2 text-muted-foreground">{admin.email}</p>
    </main>
  );
}
