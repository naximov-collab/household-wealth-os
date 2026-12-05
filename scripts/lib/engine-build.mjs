/**
 * The nightly scripts import the engine's compiled files. Rebuild them when
 * any engine source is newer than its build: a change to a shared file (the
 * RSI in tape.ts) must reach every script that uses it.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

/** @param {string} root repo root */
function engineBuildStale(root) {
  const src = join(root, "packages", "engine", "src");
  const dist = join(root, "packages", "engine", "dist");
  return readdirSync(src)
    .filter((n) => n.endsWith(".ts") && !n.endsWith(".d.ts"))
    .some((n) => {
      const out = join(dist, n.replace(/\.ts$/, ".js"));
      return !existsSync(out) || statSync(join(src, n)).mtimeMs > statSync(out).mtimeMs;
    });
}

/** @param {string} root repo root */
export function ensureEngineBuilt(root) {
  if (!engineBuildStale(root)) return;
  const result = spawnSync("npx", ["tsc", "-p", "packages/engine", "--pretty", "false"], {
    cwd: root,
    shell: true,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error("engine compile failed");
}
