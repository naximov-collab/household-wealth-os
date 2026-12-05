/**
 * Web Push sender (RFC 8291 aes128gcm payload encryption + RFC 8292 VAPID)
 * on WebCrypto only — no Node crypto, no npm dependency.
 *
 * The payload is encrypted to the browser's own key, so Apple / Google push
 * services only see ciphertext plus the VAPID signature.
 */

export type PushSubscriptionKeys = {
  endpoint: string;
  /** Browser public key, base64url, 65-byte uncompressed P-256 point. */
  p256dh: string;
  /** Browser auth secret, base64url, 16 bytes. */
  auth: string;
};

/** VAPID key pair as stored in the Worker secret (private JWK with x, y, d). */
type VapidKeys = {
  privateJwk: JsonWebKey;
  /** base64url uncompressed public key (0x04 || x || y) — the browser's applicationServerKey. */
  publicKey: string;
};

type PushSendResult =
  | { ok: true; status: number }
  | { ok: false; status: number; gone: boolean };

/** Push services we are willing to POST to — the endpoint comes from a browser. */
const PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  "fcm.googleapis.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    return false;
  }
  const host = url.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some((s) =>
    s.startsWith(".") ? host.endsWith(s) : host === s,
  );
}

// ── base64url ────────────────────────────────────────────────────────────

export function b64urlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): Uint8Array {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  const bin = atob(padded + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const enc = new TextEncoder();

/** Copy into a fresh ArrayBuffer — WebCrypto typings reject SharedArrayBuffer-backed views. */
function buf(u8: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(u8.length);
  new Uint8Array(out).set(u8);
  return out;
}

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", buf(ikm), "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: buf(salt), info: buf(info) },
    key,
    length * 8,
  );
  return new Uint8Array(bits);
}

// ── VAPID ────────────────────────────────────────────────────────────────

/** Parse the `VAPID_PRIVATE_JWK` secret. Returns null when missing or malformed. */
export function parseVapidSecret(raw: string | undefined): VapidKeys | null {
  if (!raw) return null;
  let jwk: JsonWebKey;
  try {
    jwk = JSON.parse(raw) as JsonWebKey;
  } catch {
    return null;
  }
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y || !jwk.d) {
    return null;
  }
  const x = b64urlDecode(jwk.x);
  const y = b64urlDecode(jwk.y);
  if (x.length !== 32 || y.length !== 32) return null;
  return {
    privateJwk: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d },
    publicKey: b64urlEncode(concat(new Uint8Array([4]), x, y)),
  };
}

/**
 * `Authorization: vapid t=<jwt>, k=<public key>` for one push service origin.
 * `subject` must be an https: or mailto: URL (Apple rejects anything else).
 */
export async function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64urlEncode(
    enc.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        // Apple and Google cap this at 24h; 12h leaves room for clock skew.
        exp: nowSec + 12 * 3600,
        sub: subject,
      }),
    ),
  );
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    keys.privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  // WebCrypto ECDSA already returns the raw r||s form that JWS ES256 wants.
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    enc.encode(`${header}.${claims}`),
  );
  return `vapid t=${header}.${claims}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}

// ── RFC 8291 payload encryption ──────────────────────────────────────────

const RECORD_SIZE = 4096;

/**
 * Encrypt one push message for one browser subscription (single aes128gcm record).
 * `salt` / `serverKeys` are injectable only so tests can pin RFC vectors.
 */
export async function encryptPushPayload(
  sub: Pick<PushSubscriptionKeys, "p256dh" | "auth">,
  plaintext: Uint8Array,
  opts?: { salt?: Uint8Array; serverKeys?: CryptoKeyPair },
): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(sub.p256dh);
  const authSecret = b64urlDecode(sub.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) {
    throw new Error("Invalid subscription key");
  }
  if (authSecret.length < 16) throw new Error("Invalid subscription auth");
  // 16-byte tag + 1-byte delimiter must fit in one record.
  if (plaintext.length > RECORD_SIZE - 17) throw new Error("Push payload too large");

  const serverKeys =
    opts?.serverKeys ??
    ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as CryptoKeyPair);
  const asPublic = new Uint8Array(
    (await crypto.subtle.exportKey("raw", serverKeys.publicKey)) as ArrayBuffer,
  );
  const uaKey = await crypto.subtle.importKey(
    "raw",
    buf(uaPublic),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      // The runtime field is `public` (WebCrypto spec); workers-types spells it
      // `$public` only because `public` is reserved in its generator.
      { name: "ECDH", public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      serverKeys.privateKey,
      256,
    ),
  );

  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const salt = opts?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const aesKey = await crypto.subtle.importKey("raw", buf(cek), "AES-GCM", false, [
    "encrypt",
  ]);
  // Last (and only) record: plaintext followed by the 0x02 padding delimiter.
  const record = concat(plaintext, new Uint8Array([2]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(nonce) }, aesKey, buf(record)),
  );

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, ciphertext);
}

// ── send ─────────────────────────────────────────────────────────────────

export type PushMessage = {
  title: string;
  body: string;
  /** Same-origin path the notification opens, e.g. `/markets/holding/VWRL.L`. */
  url: string;
  /** Replaces an older notification with the same tag on the device. */
  tag?: string;
};

export async function sendWebPush(
  sub: PushSubscriptionKeys,
  message: PushMessage,
  keys: VapidKeys,
  subject: string,
  fetchFn: typeof fetch = fetch,
): Promise<PushSendResult> {
  if (!isAllowedPushEndpoint(sub.endpoint)) {
    return { ok: false, status: 0, gone: true };
  }
  const body = await encryptPushPayload(sub, enc.encode(JSON.stringify(message)));
  const res = await fetchFn(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(sub.endpoint, keys, subject),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      // A price move older than an hour is not worth waking the phone for.
      TTL: "3600",
      Urgency: "high",
    },
    body: buf(body),
  });
  if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
  // 404 / 410: the browser dropped this subscription — forget it.
  return { ok: false, status: res.status, gone: res.status === 404 || res.status === 410 };
}
