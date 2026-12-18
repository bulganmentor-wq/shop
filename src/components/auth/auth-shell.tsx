import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/shop/logo";

/** Two-column auth layout (PDF §7): image + quote on the left, form on the right. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-muted lg:block">
        <Image
          src="https://placehold.co/1200x1600/d9cbb3/3b2f27/png?text=Maison"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent p-12 text-white">
          <blockquote className="max-w-md font-serif text-2xl italic leading-snug">
            “Гэр бол хамгийн удаан амьдардаг газар. Тэнд байх эд зүйл бүр тань дээр сэтгэл гаргасан байх ёстой.”
          </blockquote>
          <p className="mt-4 text-sm text-white/80">— Maison</p>
        </div>
      </aside>
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="self-start" aria-label="Нүүр хуудас">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-3xl italic">{title}</h1>
          {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
