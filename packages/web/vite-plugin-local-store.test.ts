import { describe, expect, it } from "vitest";
import { isLocalDevHost } from "./vite-plugin-local-store";

describe("isLocalDevHost", () => {
  it("allows loopback, LAN, and Tailscale", () => {
    expect(isLocalDevHost("localhost:5173")).toBe(true);
    expect(isLocalDevHost("127.0.0.1")).toBe(true);
    expect(isLocalDevHost("192.168.1.20:5173")).toBe(true);
    expect(isLocalDevHost("10.0.0.4")).toBe(true);
    expect(isLocalDevHost("100.64.1.2")).toBe(true);
    expect(isLocalDevHost("laptop.tail1234.ts.net")).toBe(true);
  });

  it("rejects public and attacker hosts", () => {
    expect(isLocalDevHost("evil.example")).toBe(false);
    expect(isLocalDevHost("finances.example.com")).toBe(false);
    expect(isLocalDevHost("8.8.8.8")).toBe(false);
    expect(isLocalDevHost("")).toBe(false);
  });
});
