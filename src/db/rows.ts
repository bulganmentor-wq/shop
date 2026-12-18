/** Rows of a raw `db.execute(sql…)` result (neon-serverless and PGlite shapes differ). */
export const rowsOf = <T = Record<string, unknown>>(r: unknown): T[] =>
  (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as T[];
