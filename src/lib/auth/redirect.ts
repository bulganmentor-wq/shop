/**
 * `?next=` may only point inside this site (PDF §6). Rejects absolute URLs,
 * protocol-relative `//host`, backslash tricks and control characters.
 */
export function safeNext(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  let value: string;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  // Never bounce back into the auth flow itself.
  if (value === "/auth" || value.startsWith("/auth/")) return fallback;
  return value;
}

export function signInUrl(next: string) {
  return `/auth/sign-in?next=${encodeURIComponent(safeNext(next))}`;
}
