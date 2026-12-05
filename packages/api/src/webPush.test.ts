import { describe, expect, it, vi } from "vitest";
import {
  b64urlDecode,
  b64urlEncode,
  encryptPushPayload,
  isAllowedPushEndpoint,
  parseVapidSecret,
  sendWebPush,
  vapidAuthorization,
} from "./webPush";

/** RFC 8291 Appendix A — the published end-to-end example. */
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPublic:
    "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublic:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

async function rfcServerKeys(): Promise<CryptoKeyPair> {
  const pub = b64urlDecode(RFC.asPublic);
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(pub.slice(1, 33)),
    y: b64urlEncode(pub.slice(33, 65)),
  };
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    { ...jwk, d: RFC.asPrivate },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
  return { privateKey, publicKey };
}

async function newVapidSecret(): Promise<string> {
  const pair = (await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  return JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
}

describe("encryptPushPayload", () => {
  it("matches the RFC 8291 worked example byte for byte", async () => {
    const out = await encryptPushPayload(
      { p256dh: RFC.uaPublic, auth: RFC.auth },
      new TextEncoder().encode(RFC.plaintext),
      { salt: b64urlDecode(RFC.salt), serverKeys: await rfcServerKeys() },
    );
    expect(b64urlEncode(out)).toBe(RFC.body);
  });

  it("uses a fresh salt and key per message", async () => {
    const sub = { p256dh: RFC.uaPublic, auth: RFC.auth };
    const msg = new TextEncoder().encode("hi");
    const a = b64urlEncode(await encryptPushPayload(sub, msg));
    const b = b64urlEncode(await encryptPushPayload(sub, msg));
    expect(a).not.toBe(b);
  });

  it("refuses a malformed browser key", async () => {
    await expect(
      encryptPushPayload({ p256dh: "AAAA", auth: RFC.auth }, new Uint8Array(1)),
    ).rejects.toThrow();
  });
});

describe("VAPID", () => {
  it("parses the secret and derives the public key", async () => {
    const keys = parseVapidSecret(await newVapidSecret());
    expect(keys).not.toBeNull();
    const pub = b64urlDecode(keys!.publicKey);
    expect(pub.length).toBe(65);
    expect(pub[0]).toBe(4);
  });

  it("rejects a secret without the private part", () => {
    expect(parseVapidSecret(undefined)).toBeNull();
    expect(parseVapidSecret("{nope")).toBeNull();
    expect(parseVapidSecret(JSON.stringify({ kty: "EC", crv: "P-256", x: "a", y: "b" }))).toBeNull();
  });

  it("signs a JWT the public key verifies, scoped to the push origin", async () => {
    const keys = parseVapidSecret(await newVapidSecret())!;
    const header = await vapidAuthorization(
      "https://web.push.apple.com/QGuQyavX/abc",
      keys,
      "https://finances.example.com",
      1_800_000_000,
    );
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, h, c, s, k] = m!;
    expect(k).toBe(keys.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(c)));
    expect(claims).toEqual({
      aud: "https://web.push.apple.com",
      exp: 1_800_000_000 + 12 * 3600,
      sub: "https://finances.example.com",
    });
    const verifyKey = await crypto.subtle.importKey(
      "raw",
      b64urlDecode(k),
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      b64urlDecode(s),
      new TextEncoder().encode(`${h}.${c}`),
    );
    expect(ok).toBe(true);
  });
});

describe("push endpoints", () => {
  it("only posts to known push services over https", () => {
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isAllowedPushEndpoint("http://web.push.apple.com/abc")).toBe(false);
    expect(isAllowedPushEndpoint("https://evil.example/web.push.apple.com")).toBe(false);
    expect(isAllowedPushEndpoint("https://web.push.apple.com.evil.example/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://x@web.push.apple.com/abc")).toBe(false);
    expect(isAllowedPushEndpoint("not a url")).toBe(false);
  });

  it("sends an encrypted body with VAPID and reports gone subscriptions", async () => {
    const keys = parseVapidSecret(await newVapidSecret())!;
    const sub = {
      endpoint: "https://web.push.apple.com/abc",
      p256dh: RFC.uaPublic,
      auth: RFC.auth,
    };
    const fetchFn = vi.fn(async (_u: RequestInfo | URL, _i?: RequestInit) => new Response(null, { status: 201 }));
    const ok = await sendWebPush(
      sub,
      { title: "t", body: "b", url: "/" },
      keys,
      "https://finances.example.com",
      fetchFn as unknown as typeof fetch,
    );
    expect(ok).toEqual({ ok: true, status: 201 });
    const init = fetchFn.mock.calls[0][1]!;
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.TTL).toBe("3600");
    expect(headers.Authorization).toMatch(/^vapid t=/);
    // Body is ciphertext — the message text never appears in clear.
    const raw = new Uint8Array(init.body as ArrayBuffer);
    expect(new TextDecoder().decode(raw)).not.toContain('"title"');

    const gone = vi.fn(async () => new Response(null, { status: 410 }));
    expect(
      await sendWebPush(sub, { title: "t", body: "b", url: "/" }, keys, "https://x.test", gone as unknown as typeof fetch),
    ).toEqual({ ok: false, status: 410, gone: true });
  });

  it("never posts to an endpoint outside the allowlist", async () => {
    const keys = parseVapidSecret(await newVapidSecret())!;
    const fetchFn = vi.fn();
    const res = await sendWebPush(
      { endpoint: "https://evil.example/x", p256dh: RFC.uaPublic, auth: RFC.auth },
      { title: "t", body: "b", url: "/" },
      keys,
      "https://x.test",
      fetchFn as unknown as typeof fetch,
    );
    expect(res.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
