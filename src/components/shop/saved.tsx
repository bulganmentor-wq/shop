"use client";

import { GitCompareArrows, Heart, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { buttonVariants } from "@/components/ui/button";
import { signInUrl } from "@/lib/auth/redirect";
import { cn } from "@/lib/utils";
import { setWishlisted } from "@/server/wishlist-actions";
import { COMPARE_MAX, getStore, loadCompare, setCompare, setStore, useStore } from "./store";

export function WishlistHydrator({ ids, signedIn }: { ids: number[]; signedIn: boolean }) {
  useEffect(() => {
    setStore({ wishlist: ids, signedIn });
  }, [ids, signedIn]);
  useEffect(() => loadCompare(), []);
  return null;
}

export function WishlistButton({ productId, name, variant = "icon" }: { productId: number; name: string; variant?: "icon" | "full" }) {
  const saved = useStore((s) => s.wishlist.includes(productId));
  const router = useRouter();

  async function toggle() {
    const pathname = window.location.pathname;
    const before = getStore().wishlist;
    if (!getStore().signedIn) {
      toast("Хүслийн жагсаалтад хадгалахын тулд нэвтэрнэ үү.", {
        action: { label: "Нэвтрэх", onClick: () => router.push(signInUrl(pathname)) },
      });
      return;
    }
    const next = !saved;
    setStore({ wishlist: next ? [productId, ...before] : before.filter((id) => id !== productId) });
    const res = await setWishlisted(productId, next);
    if (!res.ok) {
      setStore({ wishlist: before });
      if (res.needsAuth) router.push(signInUrl(pathname));
      else toast.error(res.error);
      return;
    }
    toast(next ? "Хүслийн жагсаалтад нэмлээ" : "Хүслийн жагсаалтаас хаслаа");
  }

  if (variant === "full") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-pressed={saved}
        className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 flex-1 rounded-full")}
      >
        <Heart className={cn("size-4", saved && "fill-current text-caramel")} />
        {saved ? "Хадгалсан" : "Хадгалах"}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? `${name}-г хүслийн жагсаалтаас хасах` : `${name}-г хүслийн жагсаалтад нэмэх`}
      className="grid size-9 place-items-center rounded-full bg-background/85 backdrop-blur transition hover:bg-background"
    >
      <Heart className={cn("size-4", saved && "fill-current text-caramel")} />
    </button>
  );
}

export function CompareButton({ productId, name, variant = "icon" }: { productId: number; name: string; variant?: "icon" | "full" }) {
  const on = useStore((s) => s.compare.includes(productId));
  function toggle() {
    const ids = getStore().compare;
    if (on) return setCompare(ids.filter((id) => id !== productId));
    if (ids.length >= COMPARE_MAX) {
      toast.error(`Хамгийн ихдээ ${COMPARE_MAX} бараа харьцуулна.`);
      return;
    }
    setCompare([...ids, productId]);
  }
  if (variant === "full") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-12 flex-1 rounded-full")}
      >
        <GitCompareArrows className="size-4" />
        {on ? "Харьцуулалтад байна" : "Харьцуулах"}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? `${name}-г харьцуулалтаас хасах` : `${name}-г харьцуулах`}
      className={cn(
        "grid size-9 place-items-center rounded-full backdrop-blur transition",
        on ? "bg-foreground text-background" : "bg-background/85 hover:bg-background",
      )}
    >
      <GitCompareArrows className="size-4" />
    </button>
  );
}

export function CardActions({ productId, name }: { productId: number; name: string }) {
  return (
    <>
      <WishlistButton productId={productId} name={name} />
      <CompareButton productId={productId} name={name} />
    </>
  );
}

/** Floating tray shown while 1+ products are queued for comparison. */
export function CompareTray() {
  const count = useStore((s) => s.compare.length);
  const pathname = usePathname();
  if (count === 0 || pathname === "/compare") return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div className="flex items-center gap-2 rounded-full bg-foreground py-1.5 pr-1.5 pl-4 text-sm text-background shadow-lg">
        <GitCompareArrows className="size-4" />
        <span>{count} бараа харьцуулахаар</span>
        <Link href="/compare" className="rounded-full bg-background px-3 py-1.5 text-foreground">
          Харьцуулах
        </Link>
        <button type="button" aria-label="Харьцуулалтыг цэвэрлэх" onClick={() => setCompare([])} className="grid size-8 place-items-center rounded-full hover:bg-background/10">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
