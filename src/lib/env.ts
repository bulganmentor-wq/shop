import "server-only";
import { z } from "zod";

/**
 * Server environment, validated with zod on first use.
 * Lazy so that `next build` can run without every secret present;
 * any code path that needs a value fails fast with a clear message.
 */
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    NEXT_PUBLIC_APP_URL: z.url(),
    DATABASE_URL: z.string().min(1),
    DATABASE_URL_UNPOOLED: z.string().min(1).optional(),
    NEON_AUTH_BASE_URL: z.url(),
    NEON_AUTH_COOKIE_SECRET: z.string().min(32),
    NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT: z.url().optional(),
    NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY: z.string().optional(),
    IMAGEKIT_PRIVATE_KEY: z.string().optional(),
    VERIFY_MN_MODE: z.enum(["live", "mock"]).default("mock"),
    VERIFY_MN_API_KEY: z.string().startsWith("vrf_").optional(),
    VERIFY_MN_CALLBACK_SECRET: z.string().min(1).optional(),
    VERIFY_MN_CALLBACK_SECRET_PREVIOUS: z.string().min(1).optional(),
    CRON_SECRET: z.string().min(16).optional(),
    OPENAI_API_KEY: z.string().optional(),
    NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY: z.string().optional(),
    FINGERPRINT_SECRET_API_KEY: z.string().optional(),
    NEXT_PUBLIC_FINGERPRINT_REGION: z.enum(["us", "eu", "ap"]).default("ap"),
    FINGERPRINT_RULESET_ID: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    ADMIN_ALERT_EMAIL: z.email().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV === "production" && v.VERIFY_MN_MODE === "mock" && process.env.VERCEL_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["VERIFY_MN_MODE"], message: "mock горим production-д хориотой" });
    }
    if (v.VERIFY_MN_MODE === "live" && (!v.VERIFY_MN_API_KEY || !v.VERIFY_MN_CALLBACK_SECRET)) {
      ctx.addIssue({
        code: "custom",
        path: ["VERIFY_MN_API_KEY"],
        message: "live горимд VERIFY_MN_API_KEY болон VERIFY_MN_CALLBACK_SECRET заавал",
      });
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  // Empty values (KEY= in .env) count as "not set".
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    // Names only — never print values.
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Орчны хувьсагч буруу: ${fields}`);
  }
  cached = parsed.data;
  return cached;
}
