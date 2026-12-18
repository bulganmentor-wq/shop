import "server-only";
import { createNeonAuth } from "@neon/auth/next/server";

/**
 * Neon Auth server instance. NEON_AUTH_COOKIE_SECRET (≥32 chars) must be present
 * at build time as well (createNeonAuth validates it on module load).
 */
export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL ?? "",
  cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET ?? "" },
});
