/**
 * Original receipts and statements for the tax tracker, stored in D1 in parts.
 * The browser encrypts each file with the household key and sends it as
 * base64 text, so the Worker only ever holds ciphertext and never touches it
 * byte by byte (the free plan's CPU budget is a few milliseconds). The id is
 * the SHA-256 of the original file, so the same file twice is stored once.
 */

/** Base64 characters of ciphertext: about 6 MB of original file. */
export const TAX_FILE_MAX_CHARS = 8 * 1024 * 1024;
/** D1 caps a value at 2 MB; stay well under. */
const PART_CHARS = 1_500_000;

export const isTaxFileId = (id: string) => /^[0-9a-f]{64}$/.test(id);

export function splitParts(text: string, size = PART_CHARS): string[] {
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += size) parts.push(text.slice(i, i + size));
  return parts.length ? parts : [""];
}

export async function taxFileMeta(db: D1Database, id: string): Promise<{ addedAt: string } | null> {
  const row = await db.prepare("SELECT added_at FROM tax_file_meta WHERE id = ?").bind(id).first<{ added_at: string }>();
  return row ? { addedAt: row.added_at } : null;
}

/** Stores the parts, then the meta row, so a half-finished upload is never listed. */
export async function putTaxFile(db: D1Database, id: string, text: string, now = new Date().toISOString()) {
  const parts = splitParts(text);
  await db.batch([
    db.prepare("DELETE FROM tax_file_parts WHERE id = ?").bind(id),
    ...parts.map((p, i) => db.prepare("INSERT INTO tax_file_parts (id, part, data) VALUES (?, ?, ?)").bind(id, i, p)),
  ]);
  await db
    .prepare("INSERT OR REPLACE INTO tax_file_meta (id, parts, bytes, added_at) VALUES (?, ?, ?, ?)")
    .bind(id, parts.length, text.length, now)
    .run();
}

export async function getTaxFile(db: D1Database, id: string): Promise<string | null> {
  const meta = await db.prepare("SELECT parts FROM tax_file_meta WHERE id = ?").bind(id).first<{ parts: number }>();
  if (!meta) return null;
  const { results } = await db.prepare("SELECT part, data FROM tax_file_parts WHERE id = ? ORDER BY part").bind(id).all<{ part: number; data: string }>();
  if (results.length !== meta.parts || results.some((r) => typeof r.data !== "string")) return null;
  return results.map((r) => r.data).join("");
}
