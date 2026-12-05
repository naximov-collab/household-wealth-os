/**
 * Encrypted household backup (Live data only).
 * AES-GCM + PBKDF2 via Web Crypto. Passphrase never leaves the device.
 */

import { LIVE_STORAGE_KEYS as LIVE_KEYS } from "@/features/sync/syncKeys";

const BACKUP_FORMAT = "wealth-os-backup" as const;
const BACKUP_VERSION = 1 as const;

type WealthBackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  /** base64 salt */
  salt: string;
  /** base64 iv */
  iv: string;
  /** base64 ciphertext */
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

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations: 120_000,
      hash: "SHA-256",
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Collect Live localStorage bags into a plain object. */
function collectLiveBackupPayload(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of LIVE_KEYS) {
    const v = localStorage.getItem(key);
    if (v != null) out[key] = v;
  }
  return out;
}

export function applyLiveBackupPayload(payload: Record<string, string>): number {
  let n = 0;
  for (const [key, value] of Object.entries(payload)) {
    if (!(LIVE_KEYS as readonly string[]).includes(key)) continue;
    localStorage.setItem(key, value);
    n++;
  }
  return n;
}

export async function encryptBackup(
  passphrase: string,
  payload: Record<string, string> = collectLiveBackupPayload(),
): Promise<WealthBackupFile> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Passphrase must be at least 8 characters.");
  }
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("Web Crypto not available (use HTTPS or localhost).");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const plain = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plain,
  );
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    salt: b64encode(salt.buffer),
    iv: b64encode(iv.buffer),
    ciphertext: b64encode(cipher),
  };
}

export async function decryptBackup(
  passphrase: string,
  file: WealthBackupFile,
): Promise<Record<string, string>> {
  if (file.format !== BACKUP_FORMAT) {
    throw new Error("Not a Wealth OS backup file.");
  }
  if (!passphrase) throw new Error("Passphrase required.");
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("Web Crypto not available (use HTTPS or localhost).");
  }
  const salt = b64decode(file.salt);
  const iv = b64decode(file.iv);
  const ciphertext = b64decode(file.ciphertext);
  const key = await deriveKey(passphrase, salt);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
      key,
      ciphertext.buffer as ArrayBuffer,
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as Record<
      string,
      string
    >;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid payload.");
    }
    return parsed;
  } catch {
    throw new Error("Decryption failed — wrong passphrase or corrupt file.");
  }
}

export function downloadBackupJson(file: WealthBackupFile, filename?: string): void {
  const name =
    filename ??
    `wealth-os-backup-${file.createdAt.slice(0, 10)}.json`;
  const blob = new Blob([JSON.stringify(file, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseBackupJson(text: string): WealthBackupFile {
  const parsed = JSON.parse(text) as WealthBackupFile;
  if (parsed?.format !== BACKUP_FORMAT || !parsed.ciphertext) {
    throw new Error("Invalid backup JSON.");
  }
  return parsed;
}
