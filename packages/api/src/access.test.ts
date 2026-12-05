import { generateKeyPairSync, sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ALLOWED_EMAILS,
  hasAccess,
  isAllowedEmail,
  isSameOriginRequest,
  resetAccessJwksCache,
} from "./access";

const AUD = "test-aud-tag";
const ISSUER = "https://team.cloudflareaccess.com";
const ALLOWED = new Set(DEFAULT_ALLOWED_EMAILS);

function b64url(data: Buffer | string): string {
  const buf = typeof data === "string" ? Buffer.from(data, "utf8") : data;
  return buf.toString("base64url");
}

function makeSigner(kid = "test-kid") {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: "jwk" });
  return {
    kid,
    jwk: { ...jwk, kid, alg: "RS256", use: "sig" },
    signJwt(claims: Record<string, unknown>, headerKid: string = kid): string {
      const header = b64url(
        JSON.stringify({ alg: "RS256", typ: "JWT", kid: headerKid }),
      );
      const payload = b64url(JSON.stringify(claims));
      const unsigned = `${header}.${payload}`;
      const sig = sign("RSA-SHA256", Buffer.from(unsigned), privateKey);
      return `${unsigned}.${b64url(sig)}`;
    },
  };
}

function requestWithJwt(jwt: string): Request {
  return new Request("https://finances.example.com/api/quote?symbol=ETH-GBP", {
    headers: { "cf-access-jwt-assertion": jwt },
  });
}

function accessCfg(fetchJwks: AccessConfigFetch): {
  aud: string;
  teamDomain: string;
  allowedEmails: Set<string>;
  fetchJwks: AccessConfigFetch;
} {
  return {
    aud: AUD,
    teamDomain: ISSUER,
    allowedEmails: ALLOWED,
    fetchJwks,
  };
}

type AccessConfigFetch = (url: string) => Promise<Response>;

afterEach(() => {
  resetAccessJwksCache();
});

describe("isAllowedEmail", () => {
  it("matches household emails case-insensitively", () => {
    expect(isAllowedEmail("alex@example.com", ALLOWED)).toBe(true);
    expect(isAllowedEmail("friend@example.com", ALLOWED)).toBe(false);
    expect(isAllowedEmail(undefined, ALLOWED)).toBe(false);
  });

  it("rejects wrangler-only identity on a production JWT path", () => {
    expect(isAllowedEmail("dev@localhost", ALLOWED)).toBe(false);
    expect(
      isAllowedEmail("dev@localhost", ALLOWED, { allowDevLocalhost: true }),
    ).toBe(true);
  });
});

describe("isSameOriginRequest", () => {
  it("allows missing Origin on safe methods and same-origin browser calls", () => {
    const url = "https://finances.example.com/api/household";
    expect(isSameOriginRequest(new Request(url))).toBe(true);
    expect(
      isSameOriginRequest(
        new Request(url, { headers: { origin: "https://finances.example.com" } }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request(url, {
          method: "PUT",
          headers: { origin: "https://finances.example.com" },
        }),
      ),
    ).toBe(true);
  });

  it("rejects mutating calls with no Origin or a foreign Origin", () => {
    const url = "https://finances.example.com/api/household";
    expect(isSameOriginRequest(new Request(url, { method: "PUT" }))).toBe(
      false,
    );
    expect(
      isSameOriginRequest(
        new Request(url, {
          method: "PUT",
          headers: { origin: "https://evil.example" },
        }),
      ),
    ).toBe(false);
  });
});

describe("hasAccess", () => {
  it("accepts a hostname Access JWT when ctx.access is missing", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: AUD,
      iss: ISSUER,
      email: "alex@example.com",
      type: "app",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const ok = await hasAccess(
      undefined,
      requestWithJwt(jwt),
      accessCfg(async () =>
        new Response(JSON.stringify({ keys: [signer.jwk] }), {
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    expect(ok).toBe(true);
  });

  it("still accepts wrangler ctx.access for the local allowlisted identity", async () => {
    const ctx = {
      access: {
        getIdentity: async () => ({ email: "dev@localhost" }),
      },
    };
    expect(
      await hasAccess(ctx, undefined, {
        aud: AUD,
        teamDomain: ISSUER,
        allowedEmails: ALLOWED,
      }),
    ).toBe(true);
  });

  it("rejects ctx.access when the email is not on the household allowlist", async () => {
    const ctx = {
      access: {
        getIdentity: async () => ({ email: "stranger@example.com" }),
      },
    };
    expect(
      await hasAccess(ctx, undefined, {
        aud: AUD,
        teamDomain: ISSUER,
        allowedEmails: ALLOWED,
      }),
    ).toBe(false);
  });

  it("rejects a valid JWT whose email is not on the household allowlist", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: AUD,
      iss: ISSUER,
      email: "stranger@example.com",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const ok = await hasAccess(
      undefined,
      requestWithJwt(jwt),
      accessCfg(async () =>
        new Response(JSON.stringify({ keys: [signer.jwk] })),
      ),
    );

    expect(ok).toBe(false);
  });

  it("rejects a JWT that is not an Access app token", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: AUD,
      iss: ISSUER,
      email: "alex@example.com",
      type: "identity",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const ok = await hasAccess(
      undefined,
      requestWithJwt(jwt),
      accessCfg(async () =>
        new Response(JSON.stringify({ keys: [signer.jwk] })),
      ),
    );

    expect(ok).toBe(false);
  });

  it("rejects a production-signed JWT for the wrangler-only identity", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: AUD,
      iss: ISSUER,
      email: "dev@localhost",
      type: "app",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const ok = await hasAccess(
      undefined,
      requestWithJwt(jwt),
      accessCfg(async () =>
        new Response(JSON.stringify({ keys: [signer.jwk] })),
      ),
    );

    expect(ok).toBe(false);
  });

  it("rejects a JWT with the wrong audience", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: "other-app",
      iss: ISSUER,
      email: "alex@example.com",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const ok = await hasAccess(
      undefined,
      requestWithJwt(jwt),
      accessCfg(async () =>
        new Response(JSON.stringify({ keys: [signer.jwk] })),
      ),
    );

    expect(ok).toBe(false);
  });

  it("rejects a JWT that omits exp", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: AUD,
      iss: ISSUER,
      email: "alex@example.com",
    });

    const ok = await hasAccess(
      undefined,
      requestWithJwt(jwt),
      accessCfg(async () =>
        new Response(JSON.stringify({ keys: [signer.jwk] })),
      ),
    );

    expect(ok).toBe(false);
  });

  it("rejects a request with no identity and no JWT", async () => {
    expect(
      await hasAccess(undefined, new Request("https://example.test/api/quote"), {
        aud: AUD,
        teamDomain: ISSUER,
        allowedEmails: ALLOWED,
      }),
    ).toBe(false);
  });

  it("retries once on an empty JWKS response and never caches the empty set", async () => {
    const signer = makeSigner();
    const jwt = signer.signJwt({
      aud: AUD,
      iss: ISSUER,
      email: "sam@example.com",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    let calls = 0;
    const fetchJwks: AccessConfigFetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ keys: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ keys: [signer.jwk] }));
    };

    // Transient blip: the unknown-kid retry fetches again and gets the real set.
    expect(await hasAccess(undefined, requestWithJwt(jwt), accessCfg(fetchJwks))).toBe(
      true,
    );
    expect(calls).toBe(2);
    // The good set is cached now.
    expect(await hasAccess(undefined, requestWithJwt(jwt), accessCfg(fetchJwks))).toBe(
      true,
    );
    expect(calls).toBe(2);
  });

  it("refetches the JWKS once when Cloudflare rotates to an unseen kid", async () => {
    const oldSigner = makeSigner("old-kid");
    const newSigner = makeSigner("rotated-kid");
    const claims = {
      aud: AUD,
      iss: ISSUER,
      email: "alex@example.com",
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    let published = [oldSigner.jwk];
    let calls = 0;
    const fetchJwks: AccessConfigFetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ keys: published }));
    };
    const cfg = accessCfg(fetchJwks);

    // Warm the cache with the old key.
    expect(await hasAccess(undefined, requestWithJwt(oldSigner.signJwt(claims)), cfg)).toBe(
      true,
    );
    expect(calls).toBe(1);

    // Within a minute of the last fetch an unseen kid is not worth another round trip.
    published = [newSigner.jwk];
    expect(await hasAccess(undefined, requestWithJwt(newSigner.signJwt(claims)), cfg)).toBe(
      false,
    );
    expect(calls).toBe(1);

    // Cloudflare rotates: once the refresh window has passed the new key is picked up
    // without waiting for the hour-long cache to expire.
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 61_000);
      expect(
        await hasAccess(undefined, requestWithJwt(newSigner.signJwt(claims)), cfg),
      ).toBe(true);
      expect(calls).toBe(2);

      // A token naming a made-up kid does not trigger another fetch within the minute.
      const forged = newSigner.signJwt(claims, "does-not-exist");
      expect(await hasAccess(undefined, requestWithJwt(forged), cfg)).toBe(false);
      expect(calls).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
