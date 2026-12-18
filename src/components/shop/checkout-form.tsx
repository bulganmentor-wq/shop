"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DELIVERY, UB_DISTRICTS } from "@/lib/constants";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Cart } from "@/server/cart";
import { placeOrderAction } from "@/server/checkout-actions";
import { FreeShippingBar } from "./cart";

type Defaults = { name: string; phone: string; district: string; khoroo: string; detail: string };

const inputCls =
  "h-11 w-full rounded-xl border border-input bg-card px-3.5 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive";

function Field({ label, name, error, hint, children }: { label: string; name: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={name} className="text-sm">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function CheckoutForm({
  cart,
  email,
  defaults,
  freeThreshold,
}: {
  cart: Cart;
  email: string;
  defaults: Defaults;
  freeThreshold: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [method, setMethod] = useState<"standard" | "express">("standard");
  const [ebarimt, setEbarimt] = useState<"citizen" | "org">("citizen");

  const shipping = method === "standard" && cart.subtotalMnt >= freeThreshold ? 0 : DELIVERY[method].priceMnt;
  const total = cart.subtotalMnt + shipping;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    start(async () => {
      const res = await placeOrderAction(data);
      if (res.ok) {
        router.push(`/checkout/pay/${res.orderId}`);
        return;
      }
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
    });
  }

  const err = (k: string) => errors[k];
  const aria = (k: string) => (errors[k] ? { "aria-invalid": true as const, "aria-describedby": `${k}-error` } : {});

  return (
    <form onSubmit={submit} method="post" noValidate className="grid gap-12 lg:grid-cols-[1fr_400px]">
      <div className="space-y-10">
        <section className="space-y-4">
          <h2 className="text-2xl">Холбоо барих</h2>
          <p className="text-sm text-muted-foreground">
            Баталгаа <span className="text-foreground">{email}</span> хаяг руу очно.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl">Хүргэлтийн хаяг</h2>
          <p className="text-sm text-muted-foreground">Одоогоор зөвхөн Улаанбаатар хотод хүргэнэ.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Хүлээн авагчийн нэр" name="name" error={err("name")}>
              <input id="name" name="name" autoComplete="name" defaultValue={defaults.name} className={inputCls} {...aria("name")} />
            </Field>
            <Field label="Утас" name="phone" error={err("phone")}>
              <input id="phone" name="phone" inputMode="numeric" autoComplete="tel" maxLength={8} placeholder="99112233" defaultValue={defaults.phone} className={inputCls} {...aria("phone")} />
            </Field>
            <Field label="Дүүрэг" name="district" error={err("district")}>
              <select id="district" name="district" defaultValue={defaults.district} className={inputCls} {...aria("district")}>
                <option value="" disabled>
                  Сонгох
                </option>
                {UB_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Хороо" name="khoroo" error={err("khoroo")}>
              <input id="khoroo" name="khoroo" placeholder="3-р хороо" defaultValue={defaults.khoroo} className={inputCls} {...aria("khoroo")} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Дэлгэрэнгүй хаяг" name="detail" error={err("detail")}>
                <textarea
                  id="detail"
                  name="detail"
                  rows={3}
                  placeholder="Байр, орц, давхар, тоот, орцны код"
                  defaultValue={defaults.detail}
                  className={cn(inputCls, "h-auto py-2.5")}
                  {...aria("detail")}
                />
              </Field>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl">Хүргэлт</h2>
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Хүргэлтийн төрөл">
            {(Object.keys(DELIVERY) as (keyof typeof DELIVERY)[]).map((k) => {
              const price = k === "standard" && cart.subtotalMnt >= freeThreshold ? 0 : DELIVERY[k].priceMnt;
              return (
                <label
                  key={k}
                  className={cn("flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition", method === k && "border-foreground bg-muted/50")}
                >
                  <input type="radio" name="deliveryMethod" value={k} checked={method === k} onChange={() => setMethod(k)} className="mt-1 accent-foreground" />
                  <span className="flex-1">
                    <span className="block text-sm font-medium">{DELIVERY[k].label}</span>
                    <span className="block text-xs text-muted-foreground">{DELIVERY[k].eta}</span>
                  </span>
                  <span className="text-sm tabular-nums">{price === 0 ? "Үнэгүй" : formatMnt(price)}</span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl">eBarimt</h2>
          <div className="flex gap-2" role="radiogroup" aria-label="Баримтын төрөл">
            {(
              [
                ["citizen", "Иргэн"],
                ["org", "Байгууллага"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className={cn("flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm", ebarimt === k && "border-foreground bg-muted/50")}>
                <input type="radio" name="ebarimtType" value={k} checked={ebarimt === k} onChange={() => setEbarimt(k)} className="accent-foreground" />
                {label}
              </label>
            ))}
          </div>
          {ebarimt === "citizen" ? (
            <Field label="eBarimt хэрэглэгчийн дугаар (заавал биш)" name="consumerNo" error={err("consumerNo")} hint="8 оронтой дугаараа оруулбал баримт eBarimt апп руу тань шууд орно.">
              <input id="consumerNo" name="consumerNo" inputMode="numeric" maxLength={8} className={inputCls} {...aria("consumerNo")} />
            </Field>
          ) : (
            <Field label="Байгууллагын регистр" name="regNo" error={err("regNo")} hint="7 оронтой регистрийн дугаар.">
              <input id="regNo" name="regNo" inputMode="numeric" maxLength={7} className={inputCls} {...aria("regNo")} />
            </Field>
          )}
        </section>
      </div>

      <aside className="h-fit space-y-5 rounded-2xl bg-card p-6 ring-1 ring-border lg:sticky lg:top-24">
        <h2 className="text-xl">Захиалга</h2>
        <ul className="space-y-3">
          {cart.lines.map((l) => (
            <li key={l.variantId} className="flex gap-3 text-sm">
              <span className="relative h-16 w-13 shrink-0 overflow-hidden rounded-lg bg-muted">
                {l.image && <Image src={l.image} alt="" fill sizes="52px" className="object-cover" />}
                <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-foreground text-[10px] text-background">{l.qty}</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2">{l.name}</span>
                <span className="text-xs text-muted-foreground">{[l.color, l.size].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="tabular-nums">{formatMnt(l.priceMnt * l.qty)}</span>
            </li>
          ))}
        </ul>
        <FreeShippingBar subtotal={cart.subtotalMnt} />
        <dl className="space-y-2 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Барааны дүн</dt>
            <dd className="tabular-nums">{formatMnt(cart.subtotalMnt)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Хүргэлт</dt>
            <dd className="tabular-nums">{shipping === 0 ? "Үнэгүй" : formatMnt(shipping)}</dd>
          </div>
          <div className="flex justify-between border-t pt-3 text-base">
            <dt>Нийт</dt>
            <dd className="tabular-nums">{formatMnt(total)}</dd>
          </div>
          <p className="text-xs text-muted-foreground">НӨАТ багтсан: {formatMnt(Math.round((total * 10) / 110))}</p>
        </dl>
        <Button type="submit" size="lg" disabled={pending} className="h-12 w-full rounded-full">
          {pending ? "Захиалга үүсгэж байна…" : `QPay-ээр төлөх · ${formatMnt(total)}`}
        </Button>
        <p className="text-xs text-muted-foreground">
          Захиалга үүсэхэд бараа танд 30 минут хадгалагдана. Үнэ, нөөцийг сервер дахин шалгана.
        </p>
      </aside>
    </form>
  );
}
