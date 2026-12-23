import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"], // process bootstrap: env parse + listen + signals
      // Gate: keep the server at least this well covered (measured 91.5/79.3/96.4/94.9 at v0.11.1).
      thresholds: {
        statements: 85,
        branches: 72,
        functions: 90,
        lines: 88,
      },
    },
  },
});
