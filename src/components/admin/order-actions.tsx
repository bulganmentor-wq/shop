"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { OrderStatus } from "@/db/schema";
import { formatMnt } from "@/lib/format";
import { ADMIN_TRANSITIONS, STATUS_LABELS } from "@/lib/order-state";
import {
  changeOrderStatusAction,
  recordRefundAction,
  resendConfirmationAction,
  syncReceiptAction,
  updateTrackingAction,
} from "@/server/admin-actions";

type Result = { ok: true } | { ok: false; error: string };

/** Runs a server action in a transition and toasts the outcome. */
function useAction() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>, success: string, after?: () => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          toast.success(success);
          after?.();
        } else toast.error(r.error);
      } catch {
        toast.error("Сервертэй холбогдож чадсангүй. Дахин оролдоно уу.");
      }
    });
  return { pending, run };
}

const NEXT_LABEL: Partial<Record<OrderStatus, string>> = {
  processing: "Бэлтгэж эхлэх",
  shipped: "Илгээсэн гэж тэмдэглэх",
  delivered: "Хүргэгдсэн гэж тэмдэглэх",
  cancelled: "Захиалга цуцлах",
};

// ─── Status ─────────────────────────────────────────────────────────────────
export function StatusActions({ orderId, status, carrier, trackingNumber }: { orderId: number; status: OrderStatus; carrier: string | null; trackingNumber: string | null }) {
  const [target, setTarget] = useState<OrderStatus | null>(null);
  const next = ADMIN_TRANSITIONS[status];
  if (next.length === 0) return <p className="text-sm text-muted-foreground">Энэ төлөвөөс шилжүүлэх алхам алга.</p>;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {next.map((to) => (
          <Button key={to} variant={to === "cancelled" ? "destructive" : "default"} onClick={() => setTarget(to)}>
            {NEXT_LABEL[to] ?? STATUS_LABELS[to]}
          </Button>
        ))}
      </div>
      {target && (
        <StatusDialog
          key={target}
          orderId={orderId}
          to={target}
          carrier={carrier}
          trackingNumber={trackingNumber}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}

function StatusDialog({ orderId, to, carrier, trackingNumber, onClose }: { orderId: number; to: OrderStatus; carrier: string | null; trackingNumber: string | null; onClose: () => void }) {
  const { pending, run } = useAction();
  const [c, setC] = useState(carrier ?? "");
  const [t, setT] = useState(trackingNumber ?? "");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const canNotify = to === "shipped" || to === "delivered";

  const submit = () =>
    run(
      () => changeOrderStatusAction({ orderId, to, carrier: to === "shipped" ? c : undefined, trackingNumber: to === "shipped" ? t : undefined, note, notify: canNotify && notify }),
      `Төлөв «${STATUS_LABELS[to]}» боллоо`,
      onClose,
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{NEXT_LABEL[to] ?? STATUS_LABELS[to]}</DialogTitle>
          <DialogDescription>
            {to === "cancelled" ? "Төлөгдөөгүй захиалгыг цуцалж, барааг нөөцөд буцаана. Буцаах боломжгүй." : `Захиалгын төлөвийг «${STATUS_LABELS[to]}» болгоно.`}
          </DialogDescription>
        </DialogHeader>
        <form
          id="status-form"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {to === "shipped" && (
            <>
              <label className="grid gap-1">
                <span className="text-xs text-muted-foreground">Тээвэрлэгч *</span>
                <Input value={c} onChange={(e) => setC(e.target.value)} placeholder="Жишээ: Монгол шуудан, өөрсдийн хүргэлт" maxLength={80} required />
              </label>
              <label className="grid gap-1">
                <span className="text-xs text-muted-foreground">Илгээмжийн дугаар</span>
                <Input value={t} onChange={(e) => setT(e.target.value)} maxLength={80} />
              </label>
            </>
          )}
          <label className="grid gap-1">
            <span className="text-xs text-muted-foreground">Тэмдэглэл (дотоод)</span>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
          </label>
          {canNotify && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={notify} onCheckedChange={(v) => setNotify(Boolean(v))} />
              Худалдан авагчид имэйлээр мэдэгдэх
            </label>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Болих
          </Button>
          <Button type="submit" form="status-form" variant={to === "cancelled" ? "destructive" : "default"} disabled={pending}>
            {pending ? "Хадгалж байна…" : "Батлах"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Tracking ───────────────────────────────────────────────────────────────
export function TrackingForm({ orderId, carrier, trackingNumber }: { orderId: number; carrier: string | null; trackingNumber: string | null }) {
  const { pending, run } = useAction();
  const [c, setC] = useState(carrier ?? "");
  const [t, setT] = useState(trackingNumber ?? "");
  const dirty = c !== (carrier ?? "") || t !== (trackingNumber ?? "");
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateTrackingAction({ orderId, carrier: c || null, trackingNumber: t || null }), "Хүргэлтийн мэдээлэл хадгалагдлаа");
      }}
    >
      <Input value={c} onChange={(e) => setC(e.target.value)} placeholder="Тээвэрлэгч" aria-label="Тээвэрлэгч" maxLength={80} />
      <Input value={t} onChange={(e) => setT(e.target.value)} placeholder="Илгээмжийн дугаар" aria-label="Илгээмжийн дугаар" maxLength={80} />
      <Button type="submit" variant="outline" size="sm" disabled={!dirty || pending} className="justify-self-start">
        Хадгалах
      </Button>
    </form>
  );
}

// ─── Small one-click actions ────────────────────────────────────────────────
export function ResendConfirmationButton({ orderId }: { orderId: number }) {
  const { pending, run } = useAction();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => resendConfirmationAction(orderId), "Баталгаажуулах имэйл дараалалд орлоо")}>
      Баталгаа дахин илгээх
    </Button>
  );
}

export function SyncReceiptButton({ orderId }: { orderId: number }) {
  const { pending, run } = useAction();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => syncReceiptAction(orderId), "eBarimt шинэчлэгдлээ")}>
      {pending ? "Илгээж байна…" : "eBarimt дахин оролдох"}
    </Button>
  );
}

// ─── Refund ─────────────────────────────────────────────────────────────────
export type RefundLine = { id: number; name: string; options: string; qty: number; restockedQty: number; restockable: boolean };

export function RefundButton({ orderId, remaining, lines }: { orderId: number; remaining: number; lines: RefundLine[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)} disabled={remaining <= 0}>
        Буцаалт бүртгэх
      </Button>
      {open && <RefundDialog orderId={orderId} remaining={remaining} lines={lines} onClose={() => setOpen(false)} />}
    </>
  );
}

function RefundDialog({ orderId, remaining, lines, onClose }: { orderId: number; remaining: number; lines: RefundLine[]; onClose: () => void }) {
  const { pending, run } = useAction();
  const [amount, setAmount] = useState(String(remaining));
  const [ref, setRef] = useState("");
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [restock, setRestock] = useState<Record<number, number>>({});
  const amountMnt = Number(amount.replace(/[\s,]/g, ""));
  const validAmount = Number.isSafeInteger(amountMnt) && amountMnt > 0 && amountMnt <= remaining;

  const submit = () =>
    run(
      () =>
        recordRefundAction({
          orderId,
          amountMnt,
          bankReference: ref,
          reason,
          notify,
          restock: Object.entries(restock).map(([id, qty]) => ({ orderItemId: Number(id), qty })),
        }),
      `${formatMnt(amountMnt)} буцаалт бүртгэгдлээ`,
      onClose,
    );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Буцаалт бүртгэх</DialogTitle>
          <DialogDescription>
            QPay-ээр автоматаар буцаах боломжгүй. Эхлээд мөнгийг банкаар шилжүүлээд, гүйлгээний дугаарыг энд бүртгэнэ. Үлдэгдэл: {formatMnt(remaining)}.
          </DialogDescription>
        </DialogHeader>
        <form
          id="refund-form"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (validAmount) submit();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1">
              <span className="text-xs text-muted-foreground">Дүн (₮) *</span>
              <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!validAmount} required />
            </label>
            <label className="grid gap-1">
              <span className="text-xs text-muted-foreground">Банкны гүйлгээний дугаар *</span>
              <Input value={ref} onChange={(e) => setRef(e.target.value)} minLength={3} maxLength={80} required />
            </label>
          </div>
          <label className="grid gap-1">
            <span className="text-xs text-muted-foreground">Шалтгаан</span>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} />
          </label>

          {lines.some((l) => l.restockable) && (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-xs text-muted-foreground">Нөөцөд буцаах (бараа буцаж ирсэн бол)</legend>
              {lines.map((l) => {
                const max = l.qty - l.restockedQty;
                return (
                  <div key={l.id} className="flex items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {l.name}
                      {l.options && <span className="text-muted-foreground"> · {l.options}</span>}
                    </span>
                    {l.restockable && max > 0 ? (
                      <Input
                        type="number"
                        min={0}
                        max={max}
                        value={restock[l.id] ?? 0}
                        onChange={(e) => setRestock((r) => ({ ...r, [l.id]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) }))}
                        aria-label={`${l.name} нөөцөд буцаах тоо`}
                        className="w-20"
                      />
                    ) : (
                      <span className="w-20 text-right text-xs text-muted-foreground">{l.restockable ? "буцаасан" : "—"}</span>
                    )}
                    <span className="w-12 text-right text-xs text-muted-foreground">/ {max}</span>
                  </div>
                );
              })}
            </fieldset>
          )}

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={notify} onCheckedChange={(v) => setNotify(Boolean(v))} />
            Худалдан авагчид имэйлээр мэдэгдэх
          </label>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            Болих
          </Button>
          <Button type="submit" form="refund-form" variant="destructive" disabled={pending || !validAmount || ref.trim().length < 3}>
            {pending ? "Бүртгэж байна…" : validAmount ? `${formatMnt(amountMnt)} бүртгэх` : "Бүртгэх"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
