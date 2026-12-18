"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { setStockAction } from "@/server/admin-actions";

/**
 * Inline stock editor. Saves on Enter / blur, only if the stock still equals
 * what was loaded (a concurrent checkout's decrement is never overwritten).
 */
export function StockCell({ variantId, stock, threshold, label }: { variantId: number; stock: number; threshold: number; label: string }) {
  const [expected, setExpected] = useState(stock);
  const [value, setValue] = useState(String(stock));
  const [pending, start] = useTransition();
  const n = Number(value);
  const valid = value.trim() !== "" && Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000;

  const save = () => {
    if (!valid) {
      setValue(String(expected));
      return;
    }
    if (n === expected) return;
    start(async () => {
      try {
        const r = await setStockAction({ variantId, expected, stock: n });
        if (r.ok) {
          setExpected(n);
          toast.success(`${label}: нөөц ${n}`);
        } else {
          toast.error(r.error);
          if ("current" in r && typeof r.current === "number") {
            setExpected(r.current);
            setValue(String(r.current));
          }
        }
      } catch {
        toast.error("Сервертэй холбогдож чадсангүй");
      }
    });
  };

  return (
    <Input
      type="number"
      min={0}
      max={1_000_000}
      value={value}
      disabled={pending}
      aria-label={`${label} нөөц`}
      aria-invalid={!valid}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        } else if (e.key === "Escape") setValue(String(expected));
      }}
      className={cn("w-24 text-right tabular-nums", expected === 0 ? "text-destructive" : expected <= threshold && "text-amber-700")}
    />
  );
}
