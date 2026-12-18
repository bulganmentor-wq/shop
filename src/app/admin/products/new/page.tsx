import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { adminMain, AdminHeader } from "@/components/admin/bits";
import { ProductEditor } from "@/components/admin/product-editor";
import { requireAdmin } from "@/lib/auth/guards";
import { env } from "@/lib/env";
import { blankProduct } from "@/lib/product-form";
import { listCategoriesForAdmin } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Шинэ бараа" };

export default async function NewProductPage() {
  await requireAdmin("/admin/products/new");
  const categories = await listCategoriesForAdmin();
  const e = env();
  return (
    <main className={adminMain}>
      <Link href="/admin/products" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Бараа
      </Link>
      <AdminHeader title="Шинэ бараа" subtitle="Ноорог хэлбэрээр хадгалаад, бэлэн болохоор «Идэвхтэй» болгоно." />
      <ProductEditor initial={blankProduct()} categories={categories} imagekitEnabled={Boolean(e.IMAGEKIT_PRIVATE_KEY && e.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY)} />
    </main>
  );
}
