/**
 * Production preflight: checks configuration and data before launch.
 * Prints only names and pass/fail — never a secret value.
 *
 *   vercel env pull .env.production.local --environment=production
 *   npm run preflight -- .env.production.local
 *
 * Exit code 1 when any required check fails (warnings do not fail).
 */
import { readFileSync } from "node:fs";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { config } from "dotenv";
import ws from "ws";

const file = process.argv[2] ?? ".env.production.local";
const loaded = config({ path: file, quiet: true });
if (loaded.error) {
  console.error(`✗ ${file} уншиж чадсангүй. Эхлээд: vercel env pull ${file} --environment=production`);
  process.exit(1);
}
neonConfig.webSocketConstructor = ws;

type Level = "fail" | "warn";
const results: { ok: boolean; level: Level; msg: string }[] = [];
const check = (ok: boolean, msg: string, level: Level = "fail") => results.push({ ok, level, msg });
const env = (k: string) => (process.env[k] ?? "").trim();
const set = (k: string) => env(k).length > 0;
const isUrl = (v: string, https = false) => {
  try {
    const u = new URL(v);
    return https ? u.protocol === "https:" : true;
  } catch {
    return false;
  }
};

// ─── Environment (names / format only) ─────────────────────────────────────
const appUrl = env("NEXT_PUBLIC_APP_URL");
check(isUrl(appUrl, true) && !/localhost/.test(appUrl), "NEXT_PUBLIC_APP_URL нь https production хаяг (Verify callback https шаарддаг)");
for (const k of ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "NEON_AUTH_BASE_URL"]) check(set(k), `${k} тохируулсан`);
check(env("NEON_AUTH_COOKIE_SECRET").length >= 32, "NEON_AUTH_COOKIE_SECRET ≥ 32 тэмдэгт");

check(env("VERIFY_MN_MODE") === "live", "VERIFY_MN_MODE=live (mock production-д хориотой)");
check(env("VERIFY_MN_API_KEY").startsWith("vrf_"), "VERIFY_MN_API_KEY (vrf_…) тохируулсан");
check(env("VERIFY_MN_CALLBACK_SECRET").length >= 16, "VERIFY_MN_CALLBACK_SECRET тохируулсан");
check(env("CRON_SECRET").length >= 16, "CRON_SECRET ≥ 16 тэмдэгт (Vercel Cron Authorization)");

check(set("RESEND_API_KEY"), "RESEND_API_KEY тохируулсан");
check(set("EMAIL_FROM") && !/resend\.dev/i.test(env("EMAIL_FROM")), "EMAIL_FROM нь баталгаажсан өөрийн domain (onboarding@resend.dev биш)");
check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env("ADMIN_ALERT_EMAIL")), "ADMIN_ALERT_EMAIL зөв имэйл");

check(set("OPENAI_API_KEY"), "OPENAI_API_KEY тохируулсан (AI стилист)");
check(set("NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY") && set("FINGERPRINT_SECRET_API_KEY"), "Fingerprint public + secret түлхүүр");
check(set("FINGERPRINT_RULESET_ID"), "FINGERPRINT_RULESET_ID (Bot Detection ruleset) — заавал биш", "warn");
check(
  set("NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT") && set("NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY") && set("IMAGEKIT_PRIVATE_KEY"),
  "ImageKit гурван түлхүүр (админ зураг ачаалах)",
);

// ─── Repo configuration ─────────────────────────────────────────────────────
try {
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons?: { path: string; schedule: string }[] };
  check(Boolean(vercel.crons?.some((c) => c.path === "/api/cron/reconcile")), "vercel.json: /api/cron/reconcile cron бүртгэлтэй");
} catch {
  check(false, "vercel.json уншиж чадсангүй");
}
const journal = JSON.parse(readFileSync("src/db/migrations/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };

// ─── Database (read-only) ──────────────────────────────────────────────────
async function dbChecks() {
  const url = env("DATABASE_URL_UNPOOLED") || env("DATABASE_URL");
  if (!url) return;
  const pool = new Pool({ connectionString: url, max: 1 });
  const one = async <T>(q: string) => (await pool.query(q)).rows[0] as T;
  try {
    const applied = await one<{ n: number }>(`select count(*)::int n from drizzle.__drizzle_migrations`).catch(() => ({ n: -1 }));
    check(applied.n === journal.entries.length, `Migration бүгд хийгдсэн (${applied.n}/${journal.entries.length}) — npm run db:migrate`);
    const seed = await one<{ n: number }>(`select count(*)::int n from orders where is_seed`);
    check(seed.n === 0, `Seed захиалга production DB-д байхгүй (${seed.n})`);
    const ex = await one<{ n: number }>(`select count(*)::int n from orders where email ilike '%@example.com'`);
    check(ex.n === 0, `@example.com захиалга байхгүй (${ex.n})`);
    const admins = await one<{ n: number }>(`select count(*)::int n from neon_auth."user" where role = 'admin'`);
    check(admins.n > 0, `Админ хэрэглэгч байна (${admins.n}) — npx tsx scripts/make-admin.ts <email>`);
    const active = await one<{ n: number }>(`select count(*)::int n from products where status = 'active'`);
    check(active.n > 0, `Идэвхтэй бараа байна (${active.n})`);
    const placeholder = await one<{ n: number }>(`select count(*)::int n from product_media where url ilike '%placehold.co%'`);
    check(placeholder.n === 0, `Placeholder зураг солигдсон (${placeholder.n} үлдсэн)`, "warn");
  } catch (e) {
    check(false, `DB шалгалт амжилтгүй: ${e instanceof Error ? e.message.split("\n")[0] : "error"}`);
  } finally {
    await pool.end();
  }
}

dbChecks().then(() => {
  for (const r of results) console.log(`${r.ok ? "✓" : r.level === "warn" ? "!" : "✗"} ${r.msg}`);
  const failed = results.filter((r) => !r.ok && r.level === "fail").length;
  const warned = results.filter((r) => !r.ok && r.level === "warn").length;
  console.log(`\n${failed === 0 ? "Бэлэн" : `${failed} алдаа`}${warned ? `, ${warned} анхааруулга` : ""}. Гараар шалгах зүйлсийг docs/PRODUCTION.md-ээс үзнэ үү.`);
  process.exit(failed ? 1 : 0);
});
