import { STORE_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Arched-handle bag mark (cream on espresso) + wordmark. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="oklch(0.27 0.025 50)" />
      <path d="M11 13v-1.5a5 5 0 0 1 10 0V13" fill="none" stroke="oklch(0.95 0.012 75)" strokeWidth="2" strokeLinecap="round" />
      <path d="M8.5 13h15l-1.3 11.2a2 2 0 0 1-2 1.8h-8.4a2 2 0 0 1-2-1.8z" fill="oklch(0.95 0.012 75)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="font-serif text-xl italic tracking-tight">{STORE_NAME}</span>
    </span>
  );
}
