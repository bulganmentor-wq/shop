"use client";

/**
 * Replaces the root layout when it fails: no global CSS, fonts or theme reach
 * this document, so styles are inline and follow the OS colour scheme.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as Error & { digest?: string }).digest ?? "") : "";
  return (
    <html lang="mn">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
          colorScheme: "light dark",
          textAlign: "center",
          padding: 24,
        }}
      >
        <title>Алдаа · Maison</title>
        <main role="alert">
          <p style={{ letterSpacing: 4, fontSize: 14, opacity: 0.6 }}>MAISON</p>
          <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 400, fontStyle: "italic", fontSize: 36, margin: "12px 0" }}>Ямар нэг зүйл буруу боллоо</h1>
          <p style={{ opacity: 0.7, maxWidth: 420, margin: "0 auto 24px" }}>Сайт түр ачаалагдсангүй. Хэсэг хугацааны дараа дахин оролдоно уу.</p>
          {digest ? <p style={{ fontFamily: "monospace", fontSize: 12, opacity: 0.6 }}>Код: {digest}</p> : null}
          <button
            onClick={() => retry()}
            style={{ border: 0, borderRadius: 999, padding: "12px 24px", fontSize: 14, background: "#1c1917", color: "#fff", cursor: "pointer" }}
          >
            Дахин оролдох
          </button>
        </main>
      </body>
    </html>
  );
}
