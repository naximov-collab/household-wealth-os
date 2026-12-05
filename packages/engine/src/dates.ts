import type { IsoDate } from "./types.js";

/** Convert Excel serial, Date, or string to ISO date (calendar date, no TZ shift). */
export function toIsoDate(value: unknown): IsoDate | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatLocalDate(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const utc = excelSerialToUtcDate(value);
    return formatUtcDate(utc);
  }
  if (typeof value === "string") {
    // Already ISO-like
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    // HL website CSV uses UK day-first dates (13/08/2026).
    const uk = value.trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (uk) {
      const day = Number(uk[1]);
      const month = Number(uk[2]);
      const year = Number(uk[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
    }
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return formatLocalDate(d);
  }
  return null;
}

function formatLocalDate(d: Date): IsoDate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatUtcDate(d: Date): IsoDate {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function excelSerialToUtcDate(serial: number): Date {
  const utcDays = Math.floor(serial - 25569);
  return new Date(utcDays * 86400 * 1000);
}
