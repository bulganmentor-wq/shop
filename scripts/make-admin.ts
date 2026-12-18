/**
 * Grants or revokes the admin role on an existing Neon Auth user (A7).
 * Data-only change to neon_auth.user.role — no schema is created or altered.
 *
 *   npx tsx scripts/make-admin.ts you@example.mn
 *   npx tsx scripts/make-admin.ts you@example.mn --revoke
 */
import { config } from "dotenv";
import { neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";

config({ path: ".env.local" });
neonConfig.webSocketConstructor = ws;

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const revoke = process.argv.includes("--revoke");
  if (!email || !email.includes("@")) throw new Error("Хэрэглээ: npx tsx scripts/make-admin.ts <email> [--revoke]");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
  try {
    const { rows } = await pool.query(
      `update neon_auth."user" set role = $1 where lower(email) = $2 returning id, email, role`,
      [revoke ? "user" : "admin", email],
    );
    if (rows.length === 0) throw new Error("Ийм имэйлтэй хэрэглэгч олдсонгүй. Эхлээд сайт дээр бүртгүүлнэ үү.");
    console.log(`✓ ${rows[0].email} → role=${rows[0].role}`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
