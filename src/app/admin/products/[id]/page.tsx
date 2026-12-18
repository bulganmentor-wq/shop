import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminMain, AdminHeader, PRODUCT_STATUS, Tone } from "@/components/admin/bits";
import { ProductEditor } from "@/components/admin/product-editor";
import { requireAdmin } from "@/lib/auth/guards";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { productToForm } from "@/lib/product-form";
import { getProductForEdit, listCategoriesForAdmin } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Бараа засах" };

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/products/${id}`);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [data, categories] = await Promise.all([getProductForEdit(Number(id)), listCategoriesForAdmin()]);
  if (!data) notFound();
  const { product, variants, media } = data;
  const e = env();
  return (
    <main className={adminMain}>
      <Link href="/admin/products" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Бараа
      </Link>
      <AdminHeader title={product.name} subtitle={`Сүүлд засварласан ${formatDateTime(product.updatedAt)}`}>
        <Tone tone={PRODUCT_STATUS[product.status].tone}>{PRODUCT_STATUS[product.status].label}</Tone>
      </AdminHeader>
      <ProductEditor
        key={product.updatedAt.toISOString()}
        initial={productToForm(product, variants, media)}
        categories={categories}
        imagekitEnabled={Boolean(e.IMAGEKIT_PRIVATE_KEY && e.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY)}
      />
    </main>
  );
}
