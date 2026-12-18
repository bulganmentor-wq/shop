import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";
import { safeNext } from "@/lib/auth/redirect";

/**
 * Redirect-only proxy (PDF §6). This is NOT authorization: every page, action
 * and route handler re-checks with requireUser()/requireAdmin().
 *
 * Neon Auth's middleware runs only for
 *  - the signed-in areas (/account, /wishlist, /checkout, /admin), and
 *  - any page carrying the Google OAuth `neon_auth_session_verifier` query,
 *    which the middleware exchanges for a session cookie.
 */
const PROTECTED = /^\/(account|wishlist|checkout|admin)(\/|$)/;
const VERIFIER_PARAM = "neon_auth_session_verifier";

const neonMiddleware = auth.middleware({ loginUrl: "/auth/sign-in" });

export default async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const isProtected = PROTECTED.test(pathname);
  if (!isProtected && !searchParams.has(VERIFIER_PARAM)) return NextResponse.next();

  const res = await neonMiddleware(request);

  // Neon's redirect to the login page: carry our own `?next=` back-link instead.
  const location = res.headers.get("location");
  if (isProtected && location && new URL(location, request.url).pathname === "/auth/sign-in") {
    const url = new URL("/auth/sign-in", request.url);
    url.searchParams.set("next", safeNext(pathname + search));
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml)$).*)"],
};
