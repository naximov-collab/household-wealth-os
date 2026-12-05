/**
 * Cashflow item form mapping (UI state ↔ core CashflowItem).
 */
import {
  isScheduledItem,
  monthLabel,
  type CashflowItem,
  type CashflowKind,
  type PersonId,
} from "@investment-tracker/core";

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export type CashflowFormState = {
  label: string;
  kind: CashflowKind;
  amount: number;
  /** UI mode: regular recurring vs dated future */
  timing: "regular" | "scheduled";
  /** regular: monthly | weekly | annual (smoothed) */
  regularCadence: "monthly" | "weekly" | "annual";
  /** scheduled: once | monthly | annual (calendar spikes) */
  scheduledCadence: "once" | "monthly" | "annual";
  person: PersonId;
  category: string;
  whenMonth: string;
  annualMonth: number;
  notes: string;
};

export function emptyCashflowForm(
  kind: CashflowKind = "income",
  timing: CashflowFormState["timing"] = "regular",
): CashflowFormState {
  return {
    label: "",
    kind,
    amount: 0,
    timing,
    regularCadence: "monthly",
    scheduledCadence: "once",
    person: "joint",
    category: "",
    whenMonth: thisMonth(),
    annualMonth: 1,
    notes: "",
  };
}

export function itemToForm(item: CashflowItem): CashflowFormState {
  const scheduled = isScheduledItem(item);
  return {
    label: item.label,
    kind: item.kind,
    amount: item.amount,
    timing: scheduled ? "scheduled" : "regular",
    regularCadence:
      item.cadence === "weekly" || item.cadence === "annual"
        ? item.cadence
        : "monthly",
    scheduledCadence:
      item.cadence === "annual"
        ? "annual"
        : item.cadence === "monthly" && item.whenMonth
          ? "monthly"
          : "once",
    person: item.person,
    category: item.category ?? "",
    whenMonth: item.whenMonth ?? thisMonth(),
    annualMonth: item.annualMonth ?? 1,
    notes: item.notes ?? "",
  };
}

export function formToItem(form: CashflowFormState, id: string): CashflowItem {
  if (form.timing === "scheduled") {
    if (form.scheduledCadence === "annual") {
      return {
        id,
        label: form.label.trim(),
        kind: form.kind,
        amount: form.amount,
        cadence: "annual",
        annualMonth: form.annualMonth,
        person: form.person,
        category: form.category || undefined,
        notes: form.notes || undefined,
      };
    }
    if (form.scheduledCadence === "monthly") {
      return {
        id,
        label: form.label.trim(),
        kind: form.kind,
        amount: form.amount,
        cadence: "monthly",
        whenMonth: form.whenMonth,
        person: form.person,
        category: form.category || undefined,
        notes: form.notes || undefined,
      };
    }
    return {
      id,
      label: form.label.trim(),
      kind: form.kind,
      amount: form.amount,
      cadence: "once",
      whenMonth: form.whenMonth,
      person: form.person,
      category: form.category || undefined,
      notes: form.notes || undefined,
    };
  }
  return {
    id,
    label: form.label.trim(),
    kind: form.kind,
    amount: form.amount,
    cadence: form.regularCadence,
    person: form.person,
    category: form.category || undefined,
    notes: form.notes || undefined,
  };
}

/**
 * Stamp a calendar day so `plannedEventsForMonth` can place the spike.
 * Repeating plans (monthly / annual) use "on the Nth" so the day carries
 * across months; one-offs keep a full ISO date.
 */
export function notesWithPlannedDate(
  date: string,
  notes: string,
  repeating = false,
): string {
  const clean = notes
    .replace(/\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\bon\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return clean;
  const day = Number(date.slice(8, 10));
  const suffix =
    day % 10 === 1 && day !== 11
      ? "st"
      : day % 10 === 2 && day !== 12
        ? "nd"
        : day % 10 === 3 && day !== 13
          ? "rd"
          : "th";
  const stamp = repeating ? `on the ${day}${suffix}` : date;
  return clean ? `${stamp} ${clean}` : stamp;
}

export function describeCashflowItem(item: CashflowItem): string {
  if (item.cadence === "once" && item.whenMonth) {
    return `Once · ${monthLabel(item.whenMonth)}`;
  }
  if (item.cadence === "monthly" && item.whenMonth) {
    return "Every month";
  }
  if (item.cadence === "annual" && item.annualMonth != null) {
    return `Every ${MONTH_NAMES[item.annualMonth - 1]}`;
  }
  if (item.cadence === "annual") return "Every year, spread across the months";
  if (item.cadence === "weekly") return "Every week";
  return "Every month";
}

/** Calendar date for editing a planned item in YYYY-MM (day from notes). */
export function plannedItemDateInMonth(item: CashflowItem, month: string): string {
  const notes = item.notes ?? "";
  const iso = notes.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso && iso[1].startsWith(month)) return iso[1];
  const nth = notes.match(/\b(?:on|around)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i);
  const rawDay = nth ? Number(nth[1]) : 1;
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = Math.min(last, Math.max(1, rawDay || 1));
  return `${month}-${String(day).padStart(2, "0")}`;
}

export function plannedModalCadence(
  item: CashflowItem,
): CashflowFormState["scheduledCadence"] {
  if (item.cadence === "annual") return "annual";
  if (item.cadence === "monthly" && item.whenMonth) return "monthly";
  return "once";
}

/** Strip planned date stamps from notes for the edit form. */
export function plannedNoteBody(notes: string | undefined): string {
  if (!notes) return "";
  return notes
    .replace(/\d{4}-\d{2}-\d{2}/g, "")
    .replace(/\bon\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}
