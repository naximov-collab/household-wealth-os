import type { DiskStoreFile } from "@/features/sync/syncKeys";

export type HouseholdEnvelope = {
  /** 1 = raw JSON + AES-GCM. 2 = gzip then AES-GCM (needed to fit D1's 2 MB row). */
  v: 1 | 2;
  updatedAt: string;
  lastClientId: string;
  iv: string;
  ciphertext: string;
};

function b64encode(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error("Invalid key");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function importHouseholdDek(dekHex: string): Promise<CryptoKey> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("Web Crypto not available");
  }
  const raw = hexToBytes(dekHex);
  if (raw.byteLength !== 32) throw new Error("Invalid key length");
  return crypto.subtle.importKey("raw", asArrayBuffer(raw), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}

function asArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
}

async function gzipBytes(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([asArrayBuffer(data)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzipBytes(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([asArrayBuffer(data)])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encryptHousehold(
  key: CryptoKey,
  file: DiskStoreFile,
): Promise<HouseholdEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(
    JSON.stringify({
      version: file.version,
      updatedAt: file.updatedAt,
      bags: file.bags,
      lastClientId: file.lastClientId,
    }),
  );
  const packed = await gzipBytes(plain);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    asArrayBuffer(packed),
  );
  return {
    v: 2,
    updatedAt: file.updatedAt,
    lastClientId: file.lastClientId || "unknown",
    iv: b64encode(iv.buffer),
    ciphertext: b64encode(cipher),
  };
}

async function decodePlaintext(
  version: 1 | 2,
  bytes: Uint8Array,
): Promise<Uint8Array> {
  if (version === 2) return gunzipBytes(bytes);
  try {
    JSON.parse(new TextDecoder().decode(bytes));
    return bytes;
  } catch {
    // v:1 mis-labelled gzip (old Worker rewrote v:2 as v:1)
    return gunzipBytes(bytes);
  }
}

export async function decryptHousehold(
  key: CryptoKey,
  envelope: HouseholdEnvelope,
): Promise<DiskStoreFile> {
  const iv = b64decode(envelope.iv);
  const ciphertext = b64decode(envelope.ciphertext);
  const opened = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: asArrayBuffer(iv) },
    key,
    asArrayBuffer(ciphertext),
  );
  const bytes = new Uint8Array(opened);
  const plain = await decodePlaintext(envelope.v, bytes);
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as {
    version?: number;
    updatedAt?: string;
    bags?: Record<string, string>;
    lastClientId?: string;
  };
  return {
    version: 1,
    updatedAt: parsed.updatedAt ?? envelope.updatedAt,
    bags: parsed.bags ?? {},
    lastClientId: parsed.lastClientId ?? envelope.lastClientId,
  };
}
