import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { localStorePlugin } from "./vite-plugin-local-store.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
/** Monorepo app root: packages/web → ../.. */
const monorepoRoot = path.resolve(rootDir, "../..");

/**
 * Tailscale MagicDNS and mDNS only.
 * Localhost and IP addresses stay allowed by Vite. `true` would answer any
 * public hostname. Keep the defaults and also refuse the on-disk household folder.
 */
const devAllowedHosts = [".ts.net", ".local"];
const devFsDeny = [".env", ".env.*", "*.{crt,pem}", "**/local-persist/**"];

export default defineConfig({
  plugins: [react(), tailwindcss(), localStorePlugin(monorepoRoot)],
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
  server: {
    port: 5173,
    // Listen on all interfaces: LAN, Tailscale, localhost
    host: true,
    strictPort: true,
    allowedHosts: devAllowedHosts,
    fs: {
      deny: devFsDeny,
    },
    proxy: {
      // Bypass Yahoo CORS in local dev (production uses Worker /api/prices)
      "/yahoo": {
        target: "https://query1.finance.yahoo.com",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/yahoo/, ""),
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; HLPortfolio/0.1)",
        },
      },
    },
  },
  preview: {
    port: 5173,
    host: true,
    strictPort: true,
    allowedHosts: devAllowedHosts,
  },
  optimizeDeps: {
    include: ["xlsx"],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, "/");
          if (norm.includes("node_modules/xlsx")) return "xlsx";
          if (
            norm.includes("node_modules/react-dom") ||
            norm.includes("node_modules/react-router") ||
            norm.includes("node_modules/react/")
          ) {
            return "react-vendor";
          }
          return undefined;
        },
      },
    },
  },
});
