import Link from "next/link";
import { LogoMark } from "@/components/shop/logo";
import { STORE_NAME, STORE_TAGLINE } from "@/lib/constants";
import { MAIN_NAV } from "./nav";

const COLUMNS = [
  { title: "Дэлгүүр", links: MAIN_NAV.map((l) => ({ href: l.href, label: l.label })) },
  {
    title: "Бүртгэл",
    links: [
      { href: "/account", label: "Миний бүртгэл" },
      { href: "/account/orders", label: "Захиалгууд" },
      { href: "/wishlist", label: "Хүслийн жагсаалт" },
      { href: "/cart", label: "Сагс" },
    ],
  },
  {
    title: "Тусламж",
    links: [
      { href: "/legal/shipping-returns", label: "Хүргэлт ба буцаалт" },
      { href: "/legal/terms", label: "Үйлчилгээний нөхцөл" },
      { href: "/legal/privacy", label: "Нууцлалын бодлого" },
    ],
  },
];

/** Always espresso: the `.dark` tokens apply only inside the footer (PDF §7). */
export function Footer() {
  return (
    <footer className="dark mt-24 bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-6 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <div className="flex items-center gap-2">
            <LogoMark className="[&_rect]:fill-[oklch(0.95_0.012_75)] [&_path:first-of-type]:stroke-[oklch(0.18_0.012_50)] [&_path:last-of-type]:fill-[oklch(0.18_0.012_50)]" />
            <span className="font-serif text-xl italic">{STORE_NAME}</span>
          </div>
          <p className="mt-3 max-w-xs text-sm text-muted-foreground">{STORE_TAGLINE}. Улаанбаатар хотод хүргэнэ.</p>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <h2 className="font-sans text-sm font-medium">{col.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="transition-colors hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <span>© {STORE_NAME}</span>
          <span>QPay (Verify.MN)-ээр аюулгүй төлбөр</span>
        </div>
      </div>
    </footer>
  );
}
