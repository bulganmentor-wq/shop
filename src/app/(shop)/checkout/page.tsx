import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Захиалга баталгаажуулах", robots: { index: false } };

export default async function CheckoutPage() {
  await requireUser("/checkout");
  return (
    <main className="mx-auto w-full max-w-7xl px-6 py-12">
      <h1 className="text-3xl italic">Захиалга баталгаажуулах</h1>
    </main>
  );
}
