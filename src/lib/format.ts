/** 245000 → "245,000₮" (whole MNT; no decimals). */
export function formatMnt(amount: number): string {
  return `${Math.round(amount).toLocaleString("en-US")}₮`;
}

const MN_MONTHS = ["1-р сар", "2-р сар", "3-р сар", "4-р сар", "5-р сар", "6-р сар", "7-р сар", "8-р сар", "9-р сар", "10-р сар", "11-р сар", "12-р сар"];

/** 2026-12-18 → "2026 оны 12-р сарын 18" */
export function formatDateMn(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  return `${d.getFullYear()} оны ${MN_MONTHS[d.getMonth()].replace("сар", "сарын")} ${d.getDate()}`;
}

export function pluralItems(n: number) {
  return `${n} бараа`;
}

const UB_DATETIME = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ulaanbaatar",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Ulaanbaatar time, compact: "2026.12.18 14:05". */
export function formatDateTime(input: Date | string | null | undefined): string {
  if (!input) return "—";
  const parts = Object.fromEntries(UB_DATETIME.formatToParts(typeof input === "string" ? new Date(input) : input).map((p) => [p.type, p.value]));
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}

/** Today's date in Ulaanbaatar as YYYY-MM-DD (offset days back). */
export function ubDate(daysAgo = 0): string {
  return new Date(Date.now() + 8 * 3600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);
}
