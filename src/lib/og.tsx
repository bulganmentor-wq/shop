import { ImageResponse } from "next/og";
import { STORE_NAME, STORE_TAGLINE } from "./constants";

export const OG_SIZE = { width: 1200, height: 630 };

/**
 * Shared Open Graph card. The default ImageResponse font (Geist) covers
 * Mongolian Cyrillic (Ө, Ү), so no font file is bundled.
 */
export function ogCard({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "#f5f3ef",
          color: "#1c1917",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, letterSpacing: 4 }}>{STORE_NAME.toUpperCase()}</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {eyebrow ? <div style={{ display: "flex", fontSize: 26, color: "#78716c", letterSpacing: 3, marginBottom: 18 }}>{eyebrow.toUpperCase()}</div> : null}
          <div style={{ display: "flex", fontSize: title.length > 28 ? 68 : 88, lineHeight: 1.05, maxWidth: 1000 }}>{title}</div>
          {subtitle ? <div style={{ display: "flex", fontSize: 30, color: "#57534e", marginTop: 24, maxWidth: 950 }}>{subtitle}</div> : null}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "#78716c", borderTop: "2px solid #d6d3d1", paddingTop: 24 }}>
          <span>{STORE_TAGLINE}</span>
          <span>Улаанбаатарт хүргэнэ · QPay</span>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
