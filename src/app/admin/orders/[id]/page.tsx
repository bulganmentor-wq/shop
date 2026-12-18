import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminMain, AdminHeader, Panel, StatusBadge, Tone } from "@/components/admin/bits";
import { RefundButton, ResendConfirmationButton, StatusActions, SyncReceiptButton, TrackingForm, type RefundLine } from "@/components/admin/order-actions";
import { requireAdmin } from "@/lib/auth/guards";
import { DELIVERY, orderNumber } from "@/lib/constants";
import { formatDateTime, formatMnt } from "@/lib/format";
import { REFUNDABLE, SETTLED } from "@/lib/order-state";
import { getAdminOrder } from "@/server/admin-queries";

export async function generateMetadata({ params }: PageProps<"/admin/orders/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: /^\d{1,9}$/.test(id) ? orderNumber(Number(id)) : "Захиалга" };
}

const RECEIPT_TONE = { issued: "ok", issuing: "warn", unknown: "warn", failed: "bad", returned: "muted" } as const;
const RECEIPT_LABEL = { issued: "Гарсан", issuing: "Гаргаж буй", unknown: "Тодорхойгүй", failed: "Алдаа", returned: "Буцаасан" } as const;
const PAY_TONE = { paid: "ok", open: "warn", creating: "warn", expired: "muted", create_failed: "bad", amount_mismatch: "bad", paid_needs_refund: "bad" } as const;
const PAY_LABEL = { paid: "Төлсөн", open: "Хүлээгдэж буй", creating: "Үүсгэж буй", expired: "Хугацаа дууссан", create_failed: "Үүсгэж чадаагүй", amount_mismatch: "Дүн зөрсөн", paid_needs_refund: "Буцаах шаардлагатай" } as const;
const EMAIL_TONE = { sent: "ok", pending: "warn", failed: "bad", skipped: "muted" } as const;
const EVENT_LABEL: Record<string, string> = {
  created: "Захиалга үүссэн",
  paid: "Төлбөр орсон",
  status_changed: "Төлөв өөрчлөгдсөн",
  tracking_updated: "Хүргэлтийн мэдээлэл",
  refunded: "Буцаалт",
  cancelled: "Цуцлагдсан",
  late_payment_accepted: "Хожуу төлбөр хүлээн авсан",
  late_payment_needs_refund: "Хожуу төлбөр — буцаах шаардлагатай",
  ebarimt_issued: "eBarimt гарсан",
  ebarimt_failed: "eBarimt алдаа",
  ebarimt_returned: "eBarimt буцаасан",
  email_queued: "Имэйл дараалалд",
  email_sent: "Имэйл илгээсэн",
  email_skipped: "Имэйл алгассан",
};

const optionText = (o: { color?: string | null; size?: string | null }) => [o.color, o.size].filter(Boolean).join(" / ");

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/orders/${id}`);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const data = await getAdminOrder(Number(id));
  if (!data) notFound();
  const { order: o, items, payments, paymentEvents, events, refunds, receipts, emails, customer, actorNames } = data;

  const latePaid = o.status === "cancelled" && payments.some((p) => p.status === "paid_needs_refund" && p.error !== "refunded");
  const remaining = o.totalMnt - o.refundedMnt;
  const canRefund = (REFUNDABLE.includes(o.status) || latePaid) && remaining > 0;
  const refundLines: RefundLine[] = items.map((i) => ({
    id: i.id,
    name: i.name,
    options: optionText(i.options),
    qty: i.qty,
    restockedQty: i.restockedQty,
    restockable: i.variantId !== null,
  }));
  const actor = (a: string) => actorNames[a] ?? (a.startsWith("admin:") ? "Админ" : { system: "Систем", customer: "Худалдан авагч", verify: "Verify.MN" }[a] ?? a);
  const addr = o.shippingAddress;

  return (
    <main className={adminMain}>
      <Link href="/admin/orders" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Захиалгууд
      </Link>
      <AdminHeader
        title={orderNumber(o.id)}
        subtitle={
          <>
            {formatDateTime(o.createdAt)} · {o.paidAt ? `төлсөн ${formatDateTime(o.paidAt)}` : "төлөгдөөгүй"}
            {o.isSeed && " · туршилтын өгөгдөл"}
          </>
        }
      >
        <StatusBadge status={o.status} className="h-8 px-3 text-sm" />
      </AdminHeader>

      {latePaid && (
        <Panel className="mb-6 bg-rose-50 ring-rose-200">
          <p className="text-sm text-rose-900">
            Цуцлагдсаны дараа төлбөр орсон, бараа нөөцөд үлдээгүй. Мөнгийг банкаар буцааж, доорх «Буцаалт бүртгэх»-ээр тэмдэглэнэ үү.
          </p>
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Panel title={`Бараа (${items.reduce((a, i) => a + i.qty, 0)})`}>
            <ul className="divide-y text-sm">
              {items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 py-3">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {i.imageUrl && <Image src={i.imageUrl} alt="" fill sizes="56px" className="object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    {i.productId ? (
                      <Link href={`/admin/products/${i.productId}`} className="font-medium hover:underline">
                        {i.name}
                      </Link>
                    ) : (
                      <span className="font-medium">{i.name}</span>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {[optionText(i.options), i.sku].filter(Boolean).join(" · ")}
                      {i.restockedQty > 0 && <span className="text-rose-700"> · {i.restockedQty} ш нөөцөд буцсан</span>}
                    </p>
                  </div>
                  <span className="text-muted-foreground tabular-nums">
                    {formatMnt(i.unitPriceMnt)} × {i.qty}
                  </span>
                  <span className="w-28 text-right tabular-nums">{formatMnt(i.unitPriceMnt * i.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 ml-auto grid max-w-xs grid-cols-2 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Бараа</dt>
              <dd className="text-right tabular-nums">{formatMnt(o.subtotalMnt)}</dd>
              <dt className="text-muted-foreground">{DELIVERY[o.deliveryMethod].label}</dt>
              <dd className="text-right tabular-nums">{formatMnt(o.shippingMnt)}</dd>
              {o.discountMnt > 0 && (
                <>
                  <dt className="text-muted-foreground">Хөнгөлөлт</dt>
                  <dd className="text-right tabular-nums">−{formatMnt(o.discountMnt)}</dd>
                </>
              )}
              <dt className="font-medium">Нийт</dt>
              <dd className="text-right font-medium tabular-nums">{formatMnt(o.totalMnt)}</dd>
              <dt className="text-xs text-muted-foreground">Үүнд НӨАТ</dt>
              <dd className="text-right text-xs text-muted-foreground tabular-nums">{formatMnt(o.taxMnt)}</dd>
              {o.refundedMnt > 0 && (
                <>
                  <dt className="text-rose-700">Буцаасан</dt>
                  <dd className="text-right text-rose-700 tabular-nums">−{formatMnt(o.refundedMnt)}</dd>
                  <dt className="font-medium">Цэвэр</dt>
                  <dd className="text-right font-medium tabular-nums">{formatMnt(remaining)}</dd>
                </>
              )}
            </dl>
          </Panel>

          <Panel title="Төлөв ба хүргэлт">
            <StatusActions orderId={o.id} status={o.status} carrier={o.carrier} trackingNumber={o.trackingNumber} />
            {SETTLED.includes(o.status) && (
              <div className="mt-6 grid gap-6 border-t pt-5 sm:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-xs text-muted-foreground">Тээвэрлэгч, илгээмжийн дугаар</h3>
                  <TrackingForm key={`${o.carrier}|${o.trackingNumber}`} orderId={o.id} carrier={o.carrier} trackingNumber={o.trackingNumber} />
                </div>
                <div>
                  <h3 className="mb-2 text-xs text-muted-foreground">Имэйл</h3>
                  <ResendConfirmationButton orderId={o.id} />
                </div>
              </div>
            )}
          </Panel>

          <Panel title="Буцаалт" action={canRefund ? <RefundButton orderId={o.id} remaining={remaining} lines={refundLines} /> : null}>
            {refunds.length === 0 ? (
              <p className="text-sm text-muted-foreground">{canRefund ? "Буцаалт бүртгэгдээгүй." : "Энэ захиалгад буцаалт хийх боломжгүй."}</p>
            ) : (
              <ul className="divide-y text-sm">
                {refunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
                    <span className="font-medium tabular-nums">{formatMnt(r.amountMnt)}</span>
                    <span className="text-muted-foreground">{r.bankReference}</span>
                    {r.reason && <span>{r.reason}</span>}
                    {r.restock.length > 0 && <span className="text-xs text-muted-foreground">{r.restock.reduce((a, l) => a + l.qty, 0)} ш нөөцөд</span>}
                    <span className="ml-auto text-xs text-muted-foreground">
                      {actor(`admin:${r.createdBy}`)} · {formatDateTime(r.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Түүх">
            <ol className="space-y-3 text-sm">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-caramel" />
                  <div className="min-w-0 flex-1">
                    <p>
                      {EVENT_LABEL[e.type] ?? e.type}
                      {e.status && e.type === "status_changed" && <StatusBadge status={e.status} className="ml-2 h-5" />}
                    </p>
                    {e.note && <p className="text-xs break-words text-muted-foreground">{e.note}</p>}
                  </div>
                  <span className="shrink-0 text-right text-xs text-muted-foreground">
                    {actor(e.actor)}
                    <span className="block tabular-nums">{formatDateTime(e.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Захиалагч">
            <dl className="grid gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Нэр</dt>
                <dd>{addr.name}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Холбоо барих</dt>
                <dd>
                  <a href={`mailto:${o.email}`} className="hover:underline">
                    {o.email}
                  </a>
                  <br />
                  <a href={`tel:${o.phone}`} className="hover:underline">
                    {o.phone}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Хүргэх хаяг</dt>
                <dd>
                  {addr.district}, {addr.khoroo}
                  <br />
                  {addr.detail}
                  {addr.phone && addr.phone !== o.phone && <span className="block text-muted-foreground">{addr.phone}</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Бүртгэл</dt>
                <dd>{customer ? `${customer.name || customer.email}` : "Бүртгэлгүй / устгагдсан"}</dd>
              </div>
            </dl>
          </Panel>

          <Panel title="Төлбөр (QPay)">
            {payments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Нэхэмжлэх алга.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {payments.map((p) => (
                  <li key={p.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs">{p.invoiceId ?? "—"}</span>
                      <Tone tone={PAY_TONE[p.status]}>{PAY_LABEL[p.status]}</Tone>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatMnt(p.amountMnt)} · {p.paidAt ? `төлсөн ${formatDateTime(p.paidAt)}` : `үүссэн ${formatDateTime(p.createdAt)}`}
                    </p>
                    {p.error && <p className="text-xs text-rose-700">{p.error}</p>}
                  </li>
                ))}
              </ul>
            )}
            {paymentEvents.length > 0 && (
              <details className="mt-4 text-xs">
                <summary className="cursor-pointer text-muted-foreground">Callback, шалгалтын лог ({paymentEvents.length})</summary>
                <ul className="mt-2 space-y-1">
                  {paymentEvents.map((e) => (
                    <li key={e.id} className={e.error ? "text-rose-700" : "text-muted-foreground"}>
                      {formatDateTime(e.processedAt)} · {e.source} · {e.type}
                      {e.error && ` · ${e.error}`}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>

          <Panel title="eBarimt" action={SETTLED.includes(o.status) || o.status === "refunded" ? <SyncReceiptButton orderId={o.id} /> : null}>
            <p className="mb-3 text-xs text-muted-foreground">
              {o.ebarimtType === "org" ? `Байгууллага · РД ${o.ebarimtRegNo ?? "—"}` : `Иргэн${o.ebarimtConsumerNo ? ` · ${o.ebarimtConsumerNo}` : ""}`}
            </p>
            {receipts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Баримт гараагүй.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {receipts.map((r) => (
                  <li key={r.id}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs">{r.ddtd ?? "ДДТД алга"}</span>
                      <Tone tone={RECEIPT_TONE[r.status]}>{RECEIPT_LABEL[r.status]}</Tone>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatMnt(r.amountMnt)}
                      {r.vatMnt != null && ` · НӨАТ ${formatMnt(r.vatMnt)}`} · {formatDateTime(r.issuedAt ?? r.createdAt)}
                      {r.shownAt && " · харуулсан"}
                    </p>
                    {r.error && <p className="text-xs text-rose-700">{r.error}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Имэйл">
            {emails.length === 0 ? (
              <p className="text-sm text-muted-foreground">Имэйл алга.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {emails.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate">{m.type}</span>
                      <span className="block text-xs text-muted-foreground">{formatDateTime(m.sentAt ?? m.createdAt)}</span>
                    </span>
                    <Tone tone={EMAIL_TONE[m.status]}>{m.status}</Tone>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </main>
  );
}
