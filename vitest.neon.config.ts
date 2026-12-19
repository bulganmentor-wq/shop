import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Real-Postgres concurrency suite: runs only against a Neon TEST branch (TEST_DATABASE_URL). */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/neon/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
