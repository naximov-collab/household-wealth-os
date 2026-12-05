import type { PersonId } from "@investment-tracker/core";

export const PERSON_OPTIONS: { id: PersonId; label: string }[] = [
  { id: "alex", label: "Alex" },
  { id: "sam", label: "Sam" },
  { id: "joint", label: "Joint" },
];

export function personLabel(id: PersonId): string {
  return PERSON_OPTIONS.find((p) => p.id === id)?.label ?? id;
}
