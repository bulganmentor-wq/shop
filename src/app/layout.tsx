import type { Metadata } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { STORE_NAME, STORE_TAGLINE } from "@/lib/constants";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
});

// Newsreader has no Cyrillic; Literata replaces it for headings (approved).
const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

const DESCRIPTION = "Тавилга, гэрэлтүүлэг, керамик, нэхмэл эдлэл, ноосон хувцас. Улаанбаатарт хүргэнэ.";

export const metadata: Metadata = {
  // Absolute base for canonical / Open Graph URLs (inlined at build).
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: { default: `${STORE_NAME} — ${STORE_TAGLINE}`, template: `%s · ${STORE_NAME}` },
  description: DESCRIPTION,
  openGraph: { siteName: STORE_NAME, locale: "mn_MN", type: "website", title: `${STORE_NAME} — ${STORE_TAGLINE}`, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      suppressHydrationWarning
      lang="mn"
      className={`${geistSans.variable} ${geistMono.variable} ${literata.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          {children}
          <Toaster position="top-center" />
        </ThemeProvider>
      </body>
    </html>
  );
}
