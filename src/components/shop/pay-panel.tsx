"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import type { QPayUrl } from "@/db/schema";
import { QPAY_RECEIVER_NAME } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { cancelOrderAction, mockPayAction } from "@/server/checkout-actions";

type View = { orderStatus: string; paymentStatus: string | null; holdExpiresAt: string | null };

const POLL_MS = 3_000;

function useCountdown(until: string | null) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!until) return;
    const end = Date.parse(until);
    const tick = () => setLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [until]);
  return left;
}

export function PayPanel({
  orderId,
  orderNo,
  totalMnt,
  qrImage,
  urls,
  initial,
  mock,
}: {
  orderId: number;
  orderNo: string;
  totalMnt: number;
  qrImage: string | null;
  urls: QPayUrl[];
  initial: View;
  mock: boolean;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(initial);
  const [checking, setChecking] = useState(false);
  const [busy, start] = useTransition();
  const left = useCountdown(view.holdExpiresAt);
  const done = view.orderStatus !== "pending";
  const inFlight = useRef(false);

  const check = useCallback(
    async (manual = false) => {
      if (inFlight.current) return;
      inFlight.current = true;
      if (manual) setChecking(true);
      try {
        const res = await fetch(`/api/payments/${orderId}/status`, { cache: "no-store" });
        if (res.ok) {
          const v = (await res.json()) as View;
          setView(v);
          if (v.orderStatus === "paid") router.replace(`/checkout/success/${orderId}`);
          else if (manual) toast("Төлбөр хараахан орж ирээгүй байна.");
        } else if (manual) toast.error("Төлөв шалгаж чадсангүй. Дахин оролдоно уу.");
      } catch {
        if (manual) toast.error("Сүлжээний алдаа.");
      } finally {
        inFlight.current = false;
        setChecking(false);
      }
    },
    [orderId, router],
  );

  // Poll every 3 s while the tab is visible; pause when hidden.
  useEffect(() => {
    if (done && view.orderStatus !== "cancelled") return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const startPolling = () => {
      if (!timer) timer = setInterval(() => check(), POLL_MS);
    };
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const onVis = () => (document.visibilityState === "visible" ? (check(), startPolling()) : stop());
    if (document.visibilityState === "visible") startPolling();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [check, done, view.orderStatus]);

  if (view.orderStatus === "cancelled") {
    return (
      <div className="rounded-2xl border p-8 text-center">
        <p className="font-serif text-2xl">Захиалга цуцлагдсан</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {view.paymentStatus === "paid_needs_refund"
            ? "Таны төлбөр орж ирсэн боловч бараа дууссан байна. Бид тантай холбогдож мөнгийг буцаана."
            : "Хадгалах хугацаа дууссан эсвэл та цуцалсан. Хэрэв төлбөр хийсэн бол бид автоматаар шалгана."}
        </p>
        <Link href="/cart" className={cn(buttonVariants({ variant: "outline" }), "mt-6 rounded-full")}>
          Сагс руу буцах
        </Link>
      </div>
    );
  }

  const mm = left != null ? String(Math.floor(left / 60)).padStart(2, "0") : "--";
  const ss = left != null ? String(left % 60).padStart(2, "0") : "--";

  return (
    <div className="grid gap-10 lg:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <div className="mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-2xl bg-white p-4 ring-1 ring-border">
          {mock ? (
            <div className="grid size-full place-items-center rounded-xl border-2 border-dashed border-caramel/60 p-4 text-center text-sm text-muted-foreground">
              <span>
                <span className="block font-mono text-2xl text-caramel">TEST QR</span>
                Туршилтын горим: банкны аппаар уншуулах боломжгүй. Доорх «Төлсөн болгох (mock)» товчийг дарна уу.
              </span>
            </div>
          ) : qrImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- base64 PNG from Verify.MN
            <img src={`data:image/png;base64,${qrImage}`} alt={`${orderNo} төлбөрийн QR код`} className="size-full [image-rendering:pixelated]" />
          ) : (
            <div className="grid size-full place-items-center text-sm text-muted-foreground">QR бэлтгэж байна…</div>
          )}
        </div>
        {urls.length > 0 && (
          <div className="space-y-2 lg:hidden">
            <p className="text-sm">Банкны аппаар нээх</p>
            <div className="grid grid-cols-3 gap-2">
              {urls.map((u) => (
                <a key={u.name} href={u.link} className="flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-[11px]">
                  {u.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- bank logos come from qpay.mn
                    <img src={u.logo} alt="" className="size-8 rounded-lg" />
                  ) : null}
                  {u.name}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-card p-6 text-sm ring-1 ring-border">
          <div>
            <dt className="text-muted-foreground">Захиалга</dt>
            <dd className="mt-1 font-medium">{orderNo}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Төлөх дүн</dt>
            <dd className="mt-1 text-lg tabular-nums">{formatMnt(totalMnt)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">Бараа хадгалагдах хугацаа</dt>
            <dd className="mt-1 font-mono text-2xl tabular-nums" aria-live="off">
              {mm}:{ss}
            </dd>
          </div>
        </dl>

        <div className="flex gap-3 rounded-2xl bg-muted p-4 text-sm">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-caramel" />
          <p>
            Банкны апп дээр төлбөр хүлээн авагч <strong>«{QPAY_RECEIVER_NAME}»</strong> гэж харагдана. Энэ нь манай төлбөрийн үйлчилгээ үзүүлэгч
            Verify.MN-ийн QPay данс бөгөөд таны төлбөр {orderNo} захиалгад автоматаар бүртгэгдэнэ.
          </p>
        </div>

        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Банкны аппаа нээгээд QPay хэсгээс QR кодыг уншуулна.</li>
          <li>Дүнг шалгаад төлнө.</li>
          <li>Төлбөр орж ирмэгц энэ хуудас автоматаар шилжинэ.</li>
        </ol>

        <div className="flex flex-wrap gap-3">
          <Button size="lg" className="h-12 rounded-full px-6" onClick={() => check(true)} disabled={checking}>
            {checking ? <Loader2 className="animate-spin" /> : null} Төлбөр шалгах
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 rounded-full px-6"
            disabled={busy}
            onClick={() => {
              if (!confirm("Захиалгаа цуцлах уу? Бараа нөөцөд буцна.")) return;
              start(async () => {
                const r = await cancelOrderAction(orderId);
                if (r.ok) setView((v) => ({ ...v, orderStatus: "cancelled" }));
                else toast.error("Цуцалж чадсангүй.");
              });
            }}
          >
            Цуцлах
          </Button>
          {mock && (
            <Button
              size="lg"
              variant="secondary"
              className="h-12 rounded-full px-6"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  const r = await mockPayAction(orderId);
                  if (r.ok) router.replace(`/checkout/success/${orderId}`);
                  else toast.error("Mock төлбөр амжилтгүй.");
                })
              }
            >
              Төлсөн болгох (mock)
            </Button>
          )}
        </div>
        {left === 0 && <p className="text-sm text-destructive">Хадгалах хугацаа дууслаа. Төлбөр хийсэн бол бид шалгаж мэдэгдэнэ.</p>}
      </div>
    </div>
  );
}
