import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Neon Auth's own table. Read-only for this app: it lives in a separate file that
 * drizzle-kit does NOT load (see drizzle.config.ts), so no migration ever creates
 * or alters it. Only the columns we read are declared.
 */
export const neonAuth = pgSchema("neon_auth");

export const authUsers = neonAuth.table("user", {
  id: uuid("id").primaryKey(),
  name: text("name"),
  email: text("email").notNull(),
  role: text("role"),
  createdAt: timestamp("createdAt", { withTimezone: true }),
});
