import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Миний бүртгэл", robots: { index: false } };

// Phase 2 shell; the full account page arrives in phase 7.
export default async function AccountPage() {
  const user = await requireUser("/account");
  return (
    <main className="mx-auto w-full max-w-7xl px-6 py-12">
      <h1 className="text-3xl italic">Сайн байна уу, {user.name}</h1>
      <p className="mt-2 text-muted-foreground">{user.email}</p>
    </main>
  );
}
