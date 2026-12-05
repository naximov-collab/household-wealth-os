import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    include: [
      "src/**/*.test.ts",
      "vite-plugin-local-store.test.ts",
      "vite-dev-host.test.ts",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
      "@investment-tracker/core": path.resolve(rootDir, "../core/src/index.ts"),
      "@investment-tracker/engine": path.resolve(
        rootDir,
        "../engine/src/index.ts",
      ),
      "@investment-tracker/shared": path.resolve(
        rootDir,
        "../shared/src/index.ts",
      ),
    },
  },
});
