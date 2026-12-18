import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-4xl italic">Энэ өрөө хоосон байна</h1>
      <p className="max-w-md text-muted-foreground">Таны хайсан хуудас олдсонгүй эсвэл зөөгдсөн байна.</p>
      <Link href="/" className="mt-4 rounded-full bg-primary px-6 py-3 text-sm text-primary-foreground">
        Нүүр хуудас руу
      </Link>
    </main>
  );
}
