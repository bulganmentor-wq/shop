import type { OrderStatus } from "@/db/schema";
import { STATUS_LABELS } from "@/lib/order-state";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  paid: "bg-sky-100 text-sky-900",
  processing: "bg-indigo-100 text-indigo-900",
  shipped: "bg-violet-100 text-violet-900",
  delivered: "bg-emerald-100 text-emerald-900",
  cancelled: "bg-muted text-muted-foreground",
  refunded: "bg-rose-100 text-rose-900",
  partially_refunded: "bg-orange-100 text-orange-900",
};

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap", STATUS_TONE[status], className)}>{STATUS_LABELS[status]}</span>;
}

export function Tone({ tone, children }: { tone: "ok" | "warn" | "bad" | "muted"; children: React.ReactNode }) {
  const c = { ok: "bg-emerald-100 text-emerald-900", warn: "bg-amber-100 text-amber-900", bad: "bg-rose-100 text-rose-900", muted: "bg-muted text-muted-foreground" }[tone];
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap", c)}>{children}</span>;
}

export function AdminHeader({ title, subtitle, children }: { title: string; subtitle?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({ title, action, children, className }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl bg-card p-5 ring-1 ring-border", className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-sans text-sm font-medium">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const PRODUCT_STATUS = {
  active: { label: "Идэвхтэй", tone: "ok" },
  draft: { label: "Ноорог", tone: "warn" },
  archived: { label: "Архив", tone: "muted" },
} as const;

export const adminMain = "mx-auto w-full max-w-7xl px-4 py-8 sm:px-8";
