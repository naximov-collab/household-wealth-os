import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import viteConfig from "./vite.config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const probe = path.resolve(rootDir, "../../data/local-persist/host-probe.txt");

function statusFor(port: number, host: string, urlPath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: urlPath,
        method: "GET",
        headers: { host },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

describe("dev server exposure", () => {
  let server: ViteDevServer;
  let port = 0;

  beforeAll(async () => {
    fs.mkdirSync(path.dirname(probe), { recursive: true });
    fs.writeFileSync(probe, "probe\n");
    server = await createServer({
      ...viteConfig,
      configFile: false,
      logLevel: "error",
      server: {
        ...viteConfig.server,
        port: 0,
        strictPort: false,
      },
    });
    await server.listen();
    const addr = server.httpServer?.address();
    if (!addr || typeof addr === "string") {
      throw new Error("dev server did not listen");
    }
    port = addr.port;
  }, 60_000);

  afterAll(async () => {
    await server?.close();
    fs.rmSync(probe, { force: true });
  });

  it("refuses a public hostname", async () => {
    expect(await statusFor(port, "evil.example", "/")).toBe(403);
  });

  it("still answers a Tailscale hostname and a LAN address", async () => {
    expect(await statusFor(port, "laptop.tail1234.ts.net", "/")).not.toBe(403);
    expect(await statusFor(port, "192.168.1.20", "/")).not.toBe(403);
  });

  it("still answers the local household store on this machine", async () => {
    expect(await statusFor(port, "127.0.0.1", "/api/local-store")).toBe(200);
  });

  it("does not serve the on-disk household folder", async () => {
    // Vite file URLs use forward slashes and a leading slash on every OS
    // (`/@fs/C:/Users/...` on Windows); a raw backslash path only hit the SPA fallback.
    const fsPath = probe.split(path.sep).join("/").replace(/^\/?/, "/");
    expect(await statusFor(port, "127.0.0.1", `/@fs${fsPath}`)).toBe(403);
  });
});
