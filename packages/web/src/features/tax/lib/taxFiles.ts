/**
 * Original receipts and statements: encrypted here with the household key,
 * stored by the Worker as ciphertext, decrypted here to view. The id is the
 * SHA-256 of the file, so the same file twice is stored once.
 */

import { apiBase } from "@/shared/apiBase";
import { getDek } from "@/features/sync/householdCloud";

const enc = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const dec = new TextDecoder();

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** iv (12) + AES-GCM of [header length (4) + header JSON + file bytes]. */
export async function sealFile(key: CryptoKey, bytes: Uint8Array, header: { name: string; type: string }): Promise<Uint8Array> {
  const head = enc.encode(JSON.stringify(header));
  const plain = new Uint8Array(4 + head.length + bytes.length);
  new DataView(plain.buffer).setUint32(0, head.length);
  plain.set(head, 4);
  plain.set(bytes, 4 + head.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const out = new Uint8Array(12 + sealed.length);
  out.set(iv, 0);
  out.set(sealed, 12);
  return out;
}

export async function openFile(key: CryptoKey, data: Uint8Array): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, key, data.slice(12)),
  );
  const len = new DataView(plain.buffer).getUint32(0);
  const header = JSON.parse(dec.decode(plain.subarray(4, 4 + len))) as { name: string; type: string };
  return { ...header, bytes: plain.subarray(4 + len) };
}

/** Stores the original; says whether it was already there. */
export async function storeTaxFile(bytes: Uint8Array, name: string, type: string): Promise<{ id: string; existed: boolean; addedAt?: string }> {
  const id = await sha256Hex(bytes);
  const sealed = await sealFile(await getDek(), bytes, { name, type });
  const res = await fetch(`${apiBase()}/api/tax/file/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "text/plain" },
    body: toBase64(sealed),
  });
  if (!res.ok) throw new Error(res.status === 413 ? "too large to keep (about 6 MB at most)" : "couldn't keep a copy");
  const body = (await res.json()) as { existed?: boolean; addedAt?: string };
  return { id, existed: !!body.existed, addedAt: body.addedAt };
}

/** A stored original, decrypted, as a URL this page can show or save. Revoke it when done. */
/** A kept original, decrypted: its bytes, name and type. */
export async function fetchTaxFile(id: string): Promise<{ bytes: Uint8Array; type: string; name: string }> {
  const res = await fetch(`${apiBase()}/api/tax/file/${id}`);
  if (!res.ok) throw new Error("Couldn't find that file.");
  return openFile(await getDek(), fromBase64(await res.text()));
}

export async function loadTaxFile(id: string): Promise<{ url: string; type: string; name: string }> {
  const file = await fetchTaxFile(id);
  const url = URL.createObjectURL(new Blob([file.bytes as unknown as BlobPart], { type: file.type }));
  return { url, type: file.type, name: file.name };
}
