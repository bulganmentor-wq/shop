import { Body, Container, Head, Hr, Html, Link, Preview, Section, Text } from "@react-email/components";
import type { ReactNode } from "react";
import { STORE_NAME, STORE_TAGLINE } from "@/lib/constants";

/** Shared look for every Maison email: inline styles only (mail clients ignore stylesheets). */
export const C = {
  ink: "#1c1917",
  muted: "#78716c",
  line: "#e7e5e4",
  paper: "#fafaf9",
  accent: "#44403c",
};

export const text = { fontSize: "14px", lineHeight: "22px", color: C.ink, margin: "0 0 12px" } as const;
export const small = { fontSize: "12px", lineHeight: "18px", color: C.muted, margin: "0" } as const;
export const heading = { fontFamily: "Georgia, 'Times New Roman', serif", fontSize: "24px", lineHeight: "30px", fontWeight: 400, color: C.ink, margin: "0 0 16px" } as const;
export const button = {
  display: "inline-block",
  backgroundColor: C.ink,
  color: "#ffffff",
  fontSize: "14px",
  padding: "12px 22px",
  borderRadius: "6px",
  textDecoration: "none",
} as const;

export function EmailLayout({ preview, appUrl, children }: { preview: string; appUrl: string; children: ReactNode }) {
  return (
    <Html lang="mn">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: C.paper, fontFamily: "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ maxWidth: "560px", backgroundColor: "#ffffff", border: `1px solid ${C.line}`, borderRadius: "8px", padding: "32px" }}>
          <Section style={{ marginBottom: "24px" }}>
            <Link href={appUrl} style={{ fontFamily: "Georgia, serif", fontSize: "22px", letterSpacing: "0.04em", color: C.ink, textDecoration: "none" }}>
              {STORE_NAME}
            </Link>
          </Section>
          {children}
          <Hr style={{ borderColor: C.line, margin: "28px 0 16px" }} />
          <Text style={small}>
            {STORE_NAME} · {STORE_TAGLINE}. Улаанбаатар хотод хүргэнэ.
          </Text>
          <Text style={small}>
            Асуулт байвал энэ имэйлд хариу бичээрэй.{" "}
            <Link href={`${appUrl}/legal/shipping-returns`} style={{ color: C.muted }}>
              Хүргэлт ба буцаалт
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
