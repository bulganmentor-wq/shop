import "server-only";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/db";
import { authUsers } from "@/db/auth-schema";
import { auth } from "./server";
import { signInUrl } from "./redirect";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  image: string | null;
  isAdmin: boolean;
};

/**
 * Current user or null. Authorization lives here, not in proxy.ts or layouts:
 * every page, server action and route handler calls one of these guards.
 *
 * The admin flag is read from neon_auth.user.role in the database (source of
 * truth), not from the cached session payload, so a revoked role takes effect
 * on the next request.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Wait for a real user request: prerenders (incl. runtime prefetch) stop here
  // instead of starting Neon Auth's fetch, which they would then abort.
  await connection();
  let data: Awaited<ReturnType<typeof auth.getSession>>["data"];
  try {
    ({ data } = await auth.getSession());
  } catch {
    return null;
  }
  const u = data?.user;
  if (!u?.id) return null;

  const [row] = await db
    .select({ role: authUsers.role, name: authUsers.name })
    .from(authUsers)
    .where(eq(authUsers.id, u.id))
    .limit(1);
  if (!row) return null; // deleted account with a lingering cookie

  return {
    id: u.id,
    email: u.email,
    name: row.name || u.name || u.email.split("@")[0],
    image: u.image ?? null,
    isAdmin: row.role === "admin",
  };
});

/** Pages and server actions: redirect signed-out visitors to sign-in. */
export async function requireUser(next = "/"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(signInUrl(next));
  return user;
}

/**
 * Admin pages and actions. Non-admins get a 404 so the admin area is not
 * advertised; signed-out visitors are sent to sign-in first.
 */
export async function requireAdmin(next = "/admin"): Promise<SessionUser> {
  const user = await requireUser(next);
  if (!user.isAdmin) notFound();
  return user;
}

export class AuthError extends Error {
  constructor(public status: 401 | 403) {
    super(status === 401 ? "Нэвтэрнэ үү" : "Эрх хүрэлцэхгүй");
  }
}

/** Route handlers: throw instead of redirecting (caller maps to 401/403). */
export async function requireUserApi(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError(401);
  return user;
}

export async function requireAdminApi(): Promise<SessionUser> {
  const user = await requireUserApi();
  if (!user.isAdmin) throw new AuthError(403);
  return user;
}
