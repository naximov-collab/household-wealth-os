type AccessCapable = {
  access?: { getIdentity?: () => Promise<{ email?: string } | undefined> };
};

type AccessConfig = {
  /** Access application audience tag. */
  aud: string;
  /** e.g. https://your-team.cloudflareaccess.com */
  teamDomain: string;
  /** Lowercase emails allowed past Access JWT / identity checks. */
  allowedEmails: ReadonlySet<string>;
  fetchJwks?: (url: string) => Promise<Response>;
};

/** Household Access allowlist — defense in depth beyond the Access policy. */
export const DEFAULT_ALLOWED_EMAILS: readonly string[] = [
  "alex@example.com",
  "sam@example.com",
  /** wrangler `access.dev` identity only; production Access never issues this. */
  "dev@localhost",
];

/** Wealth OS self-hosted Access app (finances.example.com only — see docs/SECURITY.md). */
const DEFAULT_ACCESS: AccessConfig = {
  aud: "<access-aud>",
  teamDomain: "https://your-team.cloudflareaccess.com",
  allowedEmails: new Set(DEFAULT_ALLOWED_EMAILS),
};

type Jwk = JsonWebKey & { kid?: string };

let jwksCache: { at: number; keys: Jwk[]; url: string } | null = null;
/** Imported verify keys — avoid importKey on every /api/* hit. */
const cryptoKeyByKid = new Map<string, CryptoKey>();
const JWKS_TTL_MS = 60 * 60 * 1000;
/** Minimum gap between forced refetches triggered by an unknown kid. */
const JWKS_REFRESH_MIN_MS = 60 * 1000;

export function resetAccessJwksCache(): void {
  jwksCache = null;
  cryptoKeyByKid.clear();
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedEmail(
  email: string | undefined,
  allowed: ReadonlySet<string>,
  opts?: { allowDevLocalhost?: boolean },
): boolean {
  if (!email) return false;
  const normalized = normalizeEmail(email);
  if (normalized === "dev@localhost") {
    return opts?.allowDevLocalhost === true && allowed.has(normalized);
  }
  return allowed.has(normalized);
}

/**
 * Same-origin browser calls only.
 * - GET/HEAD/OPTIONS: missing Origin allowed (Access redirects, curl, navigations).
 * - Mutations: Origin is required and must match — blocks cross-site form CSRF that
 *   would otherwise ride the Access session cookie without an Origin header.
 */
export function isSameOriginRequest(request: Request): boolean {
  const method = request.method.toUpperCase();
  const isSafe =
    method === "GET" || method === "HEAD" || method === "OPTIONS";
  const origin = request.headers.get("origin");
  if (!origin) return isSafe;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/**
 * Fail closed. Accept either Worker-level `ctx.access` (wrangler dev) or a
 * hostname Access JWT (`Cf-Access-Jwt-Assertion`). Hostname Access does not
 * populate `ctx.access`. Email must be on the household allowlist either way.
 */
export async function hasAccess(
  executionCtx: unknown,
  request?: Request,
  config: AccessConfig = DEFAULT_ACCESS,
): Promise<boolean> {
  const access = (executionCtx as AccessCapable | undefined)?.access;
  if (access?.getIdentity) {
    try {
      const identity = await access.getIdentity();
      if (
        isAllowedEmail(identity?.email, config.allowedEmails, {
          allowDevLocalhost: true,
        })
      ) {
        return true;
      }
    } catch {
      /* fall through to JWT */
    }
  }

  if (!request) return false;
  const jwt =
    request.headers.get("cf-access-jwt-assertion") ??
    cookieValue(request.headers.get("cookie"), "CF_Authorization");
  if (!jwt) return false;
  if (!config.aud || !config.teamDomain) return false;

  try {
    return await verifyAccessJwt(jwt, config);
  } catch {
    return false;
  }
}

export function accessConfigFromEnv(env: {
  ACCESS_AUD?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_ALLOWED_EMAILS?: string;
}): AccessConfig {
  const fromEnv = (env.ACCESS_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((s) => normalizeEmail(s))
    .filter(Boolean);
  return {
    aud: env.ACCESS_AUD?.trim() || DEFAULT_ACCESS.aud,
    teamDomain: env.ACCESS_TEAM_DOMAIN?.trim() || DEFAULT_ACCESS.teamDomain,
    allowedEmails:
      fromEnv.length > 0 ? new Set(fromEnv) : DEFAULT_ACCESS.allowedEmails,
  };
}

async function verifyAccessJwt(
  token: string,
  config: AccessConfig,
): Promise<boolean> {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string | string[];
    iss?: string;
    exp?: number;
    nbf?: number;
    email?: string;
    type?: string;
  };
  try {
    header = JSON.parse(b64urlToUtf8(headerB64)) as typeof header;
    payload = JSON.parse(b64urlToUtf8(payloadB64)) as typeof payload;
  } catch {
    return false;
  }

  if (header.alg !== "RS256") return false;
  // Access application tokens set type=app. Identity/other tokens must not pass.
  if (payload.type != null && payload.type !== "app") return false;
  if (!isAllowedEmail(payload.email, config.allowedEmails)) return false;
  if (!audMatches(payload.aud, config.aud)) return false;
  if (payload.iss !== config.teamDomain) return false;

  const now = Math.floor(Date.now() / 1000);
  // Access JWTs always carry exp — reject missing/non-numeric forever-tokens.
  if (typeof payload.exp !== "number") return false;
  if (now >= payload.exp) return false;
  if (typeof payload.nbf === "number" && now < payload.nbf) return false;

  let keys = await loadJwks(config);
  let key = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0];
  if (!key && header.kid) {
    // Cloudflare rotates signing keys; a kid the cache has not seen usually
    // means a fresh key, so refetch once (rate limited) instead of failing
    // every login for the rest of the cache hour.
    keys = await loadJwks(config, { refresh: true });
    key = keys.find((k) => k.kid === header.kid);
  }
  if (!key) return false;

  const kid = key.kid ?? header.kid ?? "default";
  let cryptoKey = cryptoKeyByKid.get(kid);
  if (!cryptoKey) {
    cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: key.kty, n: key.n, e: key.e, alg: "RS256" },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    cryptoKeyByKid.set(kid, cryptoKey);
  }
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = b64urlToBytes(sigB64);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signature, data);
}

async function loadJwks(
  config: AccessConfig,
  opts?: { refresh?: boolean },
): Promise<Jwk[]> {
  const url = `${config.teamDomain.replace(/\/$/, "")}/cdn-cgi/access/certs`;
  const fresh =
    jwksCache && jwksCache.url === url && Date.now() - jwksCache.at < JWKS_TTL_MS;
  if (fresh && !opts?.refresh) return jwksCache!.keys;
  // A forged token with a made-up kid must not turn into a JWKS fetch per request.
  if (
    fresh &&
    opts?.refresh &&
    Date.now() - jwksCache!.at < JWKS_REFRESH_MIN_MS
  ) {
    return jwksCache!.keys;
  }
  const fetchFn = config.fetchJwks ?? fetch;
  const res = await fetchFn(url);
  if (!res.ok) return [];
  const body = (await res.json()) as { keys?: Jwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  // Never cache an empty set — a transient JWKS blip must not lock out /api/* for an hour.
  if (keys.length === 0) return [];
  jwksCache = { at: Date.now(), keys, url };
  cryptoKeyByKid.clear();
  return keys;
}

function audMatches(aud: string | string[] | undefined, expected: string): boolean {
  if (typeof aud === "string") return aud === expected;
  if (Array.isArray(aud)) return aud.includes(expected);
  return false;
}

function cookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) return part.slice(idx + 1).trim();
  }
  return null;
}

function b64urlToUtf8(b64url: string): string {
  return new TextDecoder().decode(b64urlToBytes(b64url));
}

function b64urlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  const bin = atob(padded + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
