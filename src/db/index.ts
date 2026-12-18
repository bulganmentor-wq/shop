import "server-only";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";
import * as schema from "./schema";

// WebSocket Pool (not HTTP) so that interactive transactions work.
neonConfig.webSocketConstructor = ws;

type DB = NeonDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __db?: DB; __pool?: Pool };

function create(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL тохируулаагүй байна");
  const pool = new Pool({ connectionString: url, max: 5 });
  globalForDb.__pool = pool;
  return drizzle({ client: pool, schema });
}

/** Lazily created so `next build` works without a database. */
export const db: DB = new Proxy({} as DB, {
  get(_t, prop, receiver) {
    globalForDb.__db ??= create();
    return Reflect.get(globalForDb.__db, prop, receiver);
  },
});

export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema };
