"use client";

import { FingerprintProvider, useVisitorData } from "@fingerprint/react";
import { ArrowUp, Package, Sparkles, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { addLine } from "@/components/shop/cart";
import { Button } from "@/components/ui/button";
import { AI_DAILY_LIMIT, AI_MAX_MESSAGE_CHARS, AI_MAX_MESSAGES } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ChatEvent, ChatOrder, ChatProduct } from "@/server/stylist";

const FP_KEY = process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY;
const FP_REGION = (process.env.NEXT_PUBLIC_FINGERPRINT_REGION ?? "ap") as "us" | "eu" | "ap";

const SUGGESTIONS = ["Жижиг өрөөнд тохирох гэрэл", "100,000₮-өөс доош бэлэг", "Ноосон цамцны хэмжээ сонгох", "Миний захиалга хаана явж байна?"];

type Part = { kind: "products"; items: ChatProduct[] } | { kind: "order"; order: ChatOrder };
type Msg = { role: "user" | "assistant"; text: string; parts: Part[]; error?: boolean };

/**
 * Floating stylist (PDF §7). Opens from the button or any link with ?stylist=1
 * (header search, product page, home teaser). Fingerprint loads only after the
 * chat is opened. Conversations live in this component only (never stored).
 */
export function Stylist() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [prefill, setPrefill] = useState("");
  const wanted = params.get("stylist") === "1";
  const ask = params.get("ask") ?? "";

  // Adopt ?stylist=1 (and an optional ?ask= question) once, then clean the URL.
  useEffect(() => {
    if (!wanted) return;
    const q = new URLSearchParams(params.toString());
    q.delete("stylist");
    q.delete("ask");
    const rest = q.toString();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
    // Opening is a response to the URL change, deferred out of the effect body.
    queueMicrotask(() => {
      setPrefill(ask.slice(0, 300));
      setOpen(true);
    });
  }, [wanted, ask, params, pathname, router]);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="AI стилистээс асуух"
          className="fixed right-4 bottom-20 z-40 flex h-12 items-center gap-2 rounded-full bg-primary px-4 text-sm text-primary-foreground shadow-lg transition hover:opacity-90 sm:right-6 sm:bottom-6"
        >
          <Sparkles className="size-4" />
          <span className="hidden sm:inline">Стилист</span>
        </button>
      )}
      {open &&
        (FP_KEY ? (
          <FingerprintProvider apiKey={FP_KEY} region={FP_REGION}>
            <Panel prefill={prefill} onClose={() => setOpen(false)} />
          </FingerprintProvider>
        ) : (
          <Shell onClose={() => setOpen(false)} credits={null}>
            <p className="p-6 text-sm text-muted-foreground">Стилист одоогоор тохируулагдаагүй байна.</p>
          </Shell>
        ))}
    </>
  );
}

function Shell({ children, onClose, credits }: { children: React.ReactNode; onClose: () => void; credits: number | null }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <section
      role="dialog"
      aria-label="AI стилист"
      className="fixed inset-0 z-50 flex flex-col bg-background sm:inset-auto sm:right-6 sm:bottom-6 sm:h-[min(640px,calc(100svh-6rem))] sm:w-[400px] sm:rounded-2xl sm:shadow-2xl sm:ring-1 sm:ring-border"
    >
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-sans text-sm font-medium">
            <Sparkles className="size-4 text-caramel" /> AI стилист
          </h2>
          <p className="text-xs text-muted-foreground">
            {credits === null ? "Өдөрт " + AI_DAILY_LIMIT + " үнэгүй мессеж" : `Өнөөдөр ${credits} үнэгүй мессеж үлдсэн`}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Хаах" onClick={onClose}>
          <X className="size-5" />
        </Button>
      </header>
      {children}
    </section>
  );
}

function Panel({ prefill, onClose }: { prefill: string; onClose: () => void }) {
  const { getData } = useVisitorData({ immediate: false });
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState(prefill);
  const [credits, setCredits] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const eventId = useCallback(async () => {
    try {
      return (await getData()).event_id;
    } catch {
      setNotice("Таныг таних боломжгүй байна. Ad blocker ашиглаж байгаа бол энэ сайтад унтраагаад дахин оролдоно уу.");
      return null;
    }
  }, [getData]);

  // Remaining credits when the panel opens.
  useEffect(() => {
    let live = true;
    (async () => {
      const id = await eventId();
      if (!id || !live) return;
      const res = await fetch("/api/chat", { headers: { "x-fp-event-id": id }, cache: "no-store" }).catch(() => null);
      if (!live || !res) return;
      if (res.ok) setCredits(Number(res.headers.get("x-credits-left") ?? AI_DAILY_LIMIT));
      else setNotice(((await res.json().catch(() => ({}))) as { error?: string }).error ?? null);
    })();
    return () => {
      live = false;
      abortRef.current?.abort();
    };
  }, [eventId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, waiting]);

  const send = async (text: string) => {
    const content = text.trim().slice(0, AI_MAX_MESSAGE_CHARS);
    if (!content || busy || credits === 0) return;
    setBusy(true);
    setWaiting(true);
    setNotice(null);
    setInput("");
    const history: Msg[] = [...messages, { role: "user", text: content, parts: [] }];
    setMessages([...history, { role: "assistant", text: "", parts: [] }]);

    const update = (fn: (m: Msg) => Msg) =>
      setMessages((all) => {
        const copy = all.slice();
        copy[copy.length - 1] = fn(copy[copy.length - 1]!);
        return copy;
      });

    try {
      const id = await eventId();
      if (!id) throw new Error("fingerprint");
      // Only text goes back; product/order cards are summarised for context.
      const payload = history
        .filter((m) => !m.error)
        .map((m) => ({ role: m.role, content: (m.text || summarise(m.parts) || "…").slice(0, AI_MAX_MESSAGE_CHARS) }))
        .slice(-AI_MAX_MESSAGES);
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: id, messages: payload }),
        signal: ctrl.signal,
      });
      const left = res.headers.get("x-credits-left");
      if (left !== null) setCredits(Number(left));
      if (!res.ok || !res.body) {
        const err = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Алдаа гарлаа. Дахин оролдоно уу.";
        update((m) => ({ ...m, text: err, error: true }));
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as ChatEvent;
          setWaiting(false);
          if (ev.type === "text") update((m) => ({ ...m, text: m.text + ev.delta }));
          else if (ev.type === "products") update((m) => ({ ...m, parts: [...m.parts, { kind: "products", items: ev.items }] }));
          else if (ev.type === "order") update((m) => ({ ...m, parts: [...m.parts, { kind: "order", order: ev.order }] }));
          else if (ev.type === "error") {
            update((m) => ({ ...m, text: ev.message, error: true }));
            setCredits((c) => (c === null ? c : c + 1)); // refunded on the server
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") update((m) => ({ ...m, text: m.text || "Холболт тасарлаа. Дахин оролдоно уу.", error: !m.text }));
    } finally {
      setBusy(false);
      setWaiting(false);
    }
  };

  const out = credits === 0;
  return (
    <Shell onClose={onClose} credits={credits}>
      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Сайн байна уу! Би танд гэрээ тохижуулах, бэлэг сонгох, хэмжээ тааруулахад тусална. Юу хайж байна?
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy || out || credits === null}
                  onClick={() => send(s)}
                  className="rounded-full bg-muted px-3 py-1.5 text-left text-xs transition hover:bg-secondary disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <p key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm whitespace-pre-wrap text-primary-foreground">
              {m.text}
            </p>
          ) : (
            <div key={i} className="max-w-[92%] space-y-3">
              {m.text && (
                <p className={cn("rounded-2xl rounded-bl-md px-4 py-2.5 text-sm whitespace-pre-wrap", m.error ? "bg-destructive/10 text-destructive" : "bg-muted")}>{m.text}</p>
              )}
              {m.parts.map((p, j) => (p.kind === "products" ? <ProductCards key={j} items={p.items} /> : <OrderCard key={j} order={p.order} />))}
              {waiting && i === messages.length - 1 && <Typing />}
            </div>
          ),
        )}
        {notice && <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">{notice}</p>}
      </div>
      <form
        className="border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        {out ? (
          <p className="px-2 py-2 text-center text-sm text-muted-foreground">Өнөөдрийн үнэгүй мессеж дууслаа. Маргааш дахин ирээрэй.</p>
        ) : (
          <div className="flex items-end gap-2 rounded-2xl bg-muted p-1.5 pl-4">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              maxLength={AI_MAX_MESSAGE_CHARS}
              placeholder="Асуултаа бичнэ үү…"
              aria-label="Мессеж"
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
            />
            <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label="Илгээх" disabled={busy || !input.trim() || credits === null}>
              <ArrowUp className="size-4" />
            </Button>
          </div>
        )}
        <p className="mt-2 px-2 text-[11px] text-muted-foreground">AI алдаа гаргаж болно. Үнэ, нөөцийг барааны хуудаснаас шалгаарай. Чатыг хадгалахгүй.</p>
      </form>
    </Shell>
  );
}

function summarise(parts: Part[]): string {
  return parts
    .map((p) => (p.kind === "products" ? `[Харуулсан бараа: ${p.items.map((i) => i.name).join(", ")}]` : `[Харуулсан захиалга: ${p.order.number}]`))
    .join(" ");
}

function Typing() {
  return (
    <span className="inline-flex gap-1 rounded-2xl rounded-bl-md bg-muted px-4 py-3" aria-label="Бичиж байна">
      {[0, 150, 300].map((d) => (
        <span key={d} className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${d}ms` }} />
      ))}
    </span>
  );
}

function ProductCards({ items }: { items: ChatProduct[] }) {
  return (
    <div className="grid gap-2">
      {items.map((p) => (
        <ChatProductCard key={p.slug} product={p} />
      ))}
    </div>
  );
}

function ChatProductCard({ product: p }: { product: ChatProduct }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-card p-2 ring-1 ring-border">
      <Link href={`/products/${p.slug}`} className="relative h-16 w-13 shrink-0 overflow-hidden rounded-xl bg-muted">
        {p.image && <Image src={p.image} alt="" fill sizes="52px" className="object-cover" />}
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/products/${p.slug}`} className="line-clamp-1 text-sm hover:underline">
          {p.name}
        </Link>
        <p className="text-xs text-muted-foreground tabular-nums">{p.inStock ? formatMnt(p.priceMnt) : "Дууссан"}</p>
      </div>
      {p.inStock &&
        (p.variantId ? (
          <Button
            size="sm"
            className="rounded-full"
            disabled={adding}
            onClick={async () => {
              setAdding(true);
              await addLine(p.variantId!, 1);
              setAdding(false);
            }}
          >
            {adding ? "…" : "Нэмэх"}
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="rounded-full" nativeButton={false} render={<Link href={`/products/${p.slug}`} />}>
            Сонголт
          </Button>
        ))}
    </div>
  );
}

function OrderCard({ order: o }: { order: ChatOrder }) {
  return (
    <Link href={`/account/orders/${o.id}`} className="block rounded-2xl bg-card p-3 text-sm ring-1 ring-border hover:ring-foreground/30">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <Package className="size-4" /> {o.number}
        </span>
        <span className="text-xs text-muted-foreground">{o.status}</span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{o.items.join(", ")}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {o.date} · {formatMnt(o.totalMnt)}
        {o.carrier ? ` · ${o.carrier}${o.trackingNumber ? ` ${o.trackingNumber}` : ""}` : ""}
      </p>
    </Link>
  );
}
