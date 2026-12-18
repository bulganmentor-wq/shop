"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMnt } from "@/lib/format";
import { cn } from "@/lib/utils";

type Point = { day: string; revenue: number; orders: number };

const compact = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}сая` : v >= 1_000 ? `${Math.round(v / 1_000)}мян` : String(v));

export function RevenueChart({ series }: { series: Point[] }) {
  const [range, setRange] = useState<30 | 90>(30);
  const data = series.slice(-range);
  const total = data.reduce((a, p) => a + p.revenue, 0);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-sans text-sm font-medium">Орлого</h2>
          <p className="text-xs text-muted-foreground">
            Сүүлийн {range} хоногт {formatMnt(total)} (буцаалтыг хассан)
          </p>
        </div>
        <div role="group" aria-label="Хугацаа" className="flex rounded-full bg-muted p-0.5 text-xs">
          {([30, 90] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn("rounded-full px-3 py-1", range === r ? "bg-card shadow-sm" : "text-muted-foreground")}
            >
              {r} хоног
            </button>
          ))}
        </div>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-caramel)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--color-caramel)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="day" tickFormatter={(d: string) => d.slice(5).replace("-", "/")} tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="var(--color-muted-foreground)" />
            <YAxis tickFormatter={compact} tickLine={false} axisLine={false} fontSize={11} width={48} stroke="var(--color-muted-foreground)" />
            <Tooltip
              formatter={(v) => [formatMnt(Number(v)), "Орлого"]}
              labelFormatter={(d) => String(d)}
              contentStyle={{ borderRadius: 12, border: "1px solid var(--color-border)", background: "var(--color-card)", fontSize: 12 }}
            />
            <Area type="monotone" dataKey="revenue" stroke="var(--color-caramel)" strokeWidth={2} fill="url(#rev)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
