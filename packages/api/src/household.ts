/** D1 Free row cap is 2 MB. Client gzip keeps the live book well under this. */
export const HOUSEHOLD_MAX_BYTES = 1_800_000;

type HouseholdEnvelope = {
  v: 1 | 2;
  updatedAt: string;
  lastClientId: string;
  iv: string;
  ciphertext: string;
};

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

const ISO_UPDATED_AT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Charset + padding only — do not decode ciphertext (Worker CPU). */
function looksLikeB64(s: string): boolean {
  if (s.length === 0 || s.length % 4 !== 0) return false;
  return /^[A-Za-z0-9+/_-]+=*$/.test(s);
}

function ivByteLength(b64: string): number {
  try {
    const padded = b64.replace(/-/g, "+").replace(/_/g, "/");
    const pad =
      padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
    return atob(padded + pad).length;
  } catch {
    return 0;
  }
}

/** Validate envelope metadata only — never inspect ciphertext contents. */
export function parseEnvelope(raw: unknown): HouseholdEnvelope | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== 1 && o.v !== 2) return null;
  if (!isNonEmptyString(o.updatedAt) || o.updatedAt.length > 40) return null;
  if (!ISO_UPDATED_AT.test(o.updatedAt)) return null;
  if (!isNonEmptyString(o.lastClientId) || o.lastClientId.length > 128) {
    return null;
  }
  if (!isNonEmptyString(o.iv) || o.iv.length > 64 || !looksLikeB64(o.iv)) {
    return null;
  }
  const ivLen = ivByteLength(o.iv);
  if (ivLen < 12 || ivLen > 16) return null;
  // Ciphertext is base64; keep well under the D1 / PUT body cap.
  if (
    !isNonEmptyString(o.ciphertext) ||
    o.ciphertext.length > HOUSEHOLD_MAX_BYTES ||
    !looksLikeB64(o.ciphertext)
  ) {
    return null;
  }
  return {
    v: o.v,
    updatedAt: o.updatedAt,
    lastClientId: o.lastClientId,
    iv: o.iv,
    ciphertext: o.ciphertext,
  };
}

export async function getHouseholdPayload(
  db: D1Database,
): Promise<string | null> {
  const row = await db
    .prepare("SELECT payload FROM household_blob WHERE id = 1")
    .first<{ payload: string }>();
  return row?.payload ?? null;
}

/** Lightweight poll — columns only, never the ciphertext payload. */
export async function getHouseholdMeta(
  db: D1Database,
): Promise<{
  updatedAt: string;
  lastClientId: string;
  byteLength: number;
} | null> {
  const row = await db
    .prepare(
      "SELECT updated_at, last_client_id, byte_length FROM household_blob WHERE id = 1",
    )
    .first<{
      updated_at: string;
      last_client_id: string;
      byte_length: number;
    }>();
  if (!row) return null;
  return {
    updatedAt: row.updated_at,
    lastClientId: row.last_client_id,
    byteLength: Number(row.byte_length) || 0,
  };
}

export async function putHouseholdPayload(
  db: D1Database,
  envelope: HouseholdEnvelope,
  byteLength: number,
): Promise<void> {
  const payload = JSON.stringify(envelope);
  await db
    .prepare(
      `INSERT INTO household_blob (id, payload, updated_at, last_client_id, byte_length)
       VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         payload = excluded.payload,
         updated_at = excluded.updated_at,
         last_client_id = excluded.last_client_id,
         byte_length = excluded.byte_length`,
    )
    .bind(payload, envelope.updatedAt, envelope.lastClientId, byteLength)
    .run();
}
