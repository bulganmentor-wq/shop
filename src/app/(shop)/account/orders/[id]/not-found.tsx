import Link from "next/link";

export default function OrderNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <h1 className="text-3xl italic">Захиалга олдсонгүй</h1>
      <p className="text-muted-foreground">Энэ захиалга байхгүй эсвэл таны бүртгэлд хамаарахгүй.</p>
      <Link href="/account/orders" className="mt-4 rounded-full bg-primary px-6 py-3 text-sm text-primary-foreground">
        Миний захиалгууд
      </Link>
    </main>
  );
}
