"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Shared error-boundary UI. Shows only the digest (server details are never sent to the client). */
export function ErrorView({ error, retry, home = "/", homeLabel = "Нүүр хуудас руу" }: { error: unknown; retry: () => void; home?: string; homeLabel?: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";

  return (
    <main role="alert" className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <p className="font-mono text-sm text-muted-foreground">Алдаа</p>
      <h1 className="text-4xl italic">Ямар нэг зүйл буруу боллоо</h1>
      <p className="max-w-md text-muted-foreground">
        Хуудсыг ачаалах үед алдаа гарлаа. Дахин оролдоно уу. Асуудал үргэлжилбэл бидэнтэй холбогдоорой.
      </p>
      {digest ? <p className="font-mono text-xs text-muted-foreground">Код: {digest}</p> : null}
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Button onClick={() => retry()} className="rounded-full px-6">
          Дахин оролдох
        </Button>
        <Button variant="outline" className="rounded-full px-6" nativeButton={false} render={<Link href={home} />}>
          {homeLabel}
        </Button>
      </div>
    </main>
  );
}
