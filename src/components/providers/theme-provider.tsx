"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Light theme only (PDF §7). The footer uses the scoped `.dark` class, not next-themes. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider attribute="class" forcedTheme="light" enableSystem={false} disableTransitionOnChange>
      {children}
    </NextThemesProvider>
  );
}
