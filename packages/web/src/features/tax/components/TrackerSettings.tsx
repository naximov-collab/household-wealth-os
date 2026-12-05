/** Every tracker constant, editable: people for the year, rates and bands, streams and owners. */

import { useState } from "react";
import type { TaxTrackerPerson, TaxTrackerSettings, TaxTrackerYear } from "@investment-tracker/core";
import { Field, FormGrid, inputClass, moneyInputProps } from "@/shared/FormFields";
import { Card, CardHeader } from "@/shared/ui";
import { personLabel } from "@/shared/personLabels";

function Num({ label, value, onChange, hint }: { label: string; value: number; onChange: (n: number) => void; hint?: string }) {
  const [text, setText] = useState(String(value));
  return (
    <Field label={label} hint={hint}>
      <input
        {...moneyInputProps}
        className={inputClass}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = Number(text);
          if (Number.isFinite(n) && n !== value) onChange(n);
          else setText(String(value));
        }}
      />
    </Field>
  );
}

const BAND_FIELDS: Array<[keyof TaxTrackerYear["bands"], string]> = [
  ["personalAllowance", "Personal allowance £"],
  ["basicBand", "Basic rate band £"],
  ["additionalFrom", "Additional rate from £"],
  ["taperFrom", "Allowance taper from £"],
  ["propertyAllowance", "Property allowance £"],
  ["class4Lower", "Class 4 NI from £"],
  ["class4Upper", "Class 4 NI upper limit £"],
  ["basicRate", "Basic rate"],
  ["higherRate", "Higher rate"],
  ["additionalRate", "Additional rate"],
  ["class4MainRate", "Class 4 main rate"],
  ["class4UpperRate", "Class 4 upper rate"],
  ["financeCreditRate", "Mortgage interest credit rate"],
];

export function TrackerSettings({
  settings,
  yearId,
  readOnly,
  onChange,
}: {
  settings: TaxTrackerSettings;
  yearId: string;
  readOnly: boolean;
  onChange: (s: TaxTrackerSettings) => void;
}) {
  const year = settings.years.find((y) => y.id === yearId);
  const setYear = (next: TaxTrackerYear) => onChange({ ...settings, years: settings.years.map((y) => (y.id === next.id ? next : y)) });
  const setPerson = (p: TaxTrackerPerson) => year && setYear({ ...year, people: year.people.map((x) => (x.person === p.person ? p : x)) });

  return (
    <Card className="mb-4">
      <CardHeader title="Settings" meta={year ? `For ${year.label}` : undefined} />
      <fieldset disabled={readOnly} className="space-y-5">
        {year
          ? year.people.map((p) => (
              <section key={`${year.id}-${p.person}`} aria-label={personLabel(p.person)}>
                <h3 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">{personLabel(p.person)}</h3>
                <FormGrid>
                  <Num label="Salary through PAYE £" value={p.salary} onChange={(salary) => setPerson({ ...p, salary })} />
                  <Num label="Savings interest £" hint="Counts only for the £100k test" value={p.interest} onChange={(interest) => setPerson({ ...p, interest })} />
                  <Num label="Payments on account set £" value={p.paymentsOnAccount} onChange={(paymentsOnAccount) => setPerson({ ...p, paymentsOnAccount })} />
                  <Num label="Mortgage interest relief brought forward £" value={p.financeBroughtForward} onChange={(financeBroughtForward) => setPerson({ ...p, financeBroughtForward })} />
                </FormGrid>
              </section>
            ))
          : null}

        <section aria-label="Streams">
          <h3 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">Streams and owners</h3>
          <ul className="space-y-3">
            {settings.streams.map((s, i) => (
              <li key={s.name} className="rounded-[var(--radius-md)] border border-[var(--color-line)] p-3">
                <p className="text-sm font-semibold text-[var(--color-ink)]">
                  {s.name} <span className="text-xs font-normal text-[var(--color-muted)]">{s.type === "property" ? "property" : "self-employed"}</span>
                </p>
                <FormGrid>
                  {(["alex", "sam"] as const).map((person) => (
                    <Num
                      key={person}
                      label={`${personLabel(person)} share %`}
                      value={Math.round((s.owners[person] ?? 0) * 1000) / 10}
                      onChange={(n) => {
                        const streams = [...settings.streams];
                        streams[i] = { ...s, owners: { ...s.owners, [person]: Math.max(0, Math.min(100, n)) / 100 } };
                        onChange({ ...settings, streams });
                      }}
                    />
                  ))}
                </FormGrid>
              </li>
            ))}
          </ul>
        </section>

        {year ? (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-[var(--color-ink)]">Rates and bands for {year.label}</summary>
            <div className="mt-2">
              <FormGrid>
                {BAND_FIELDS.map(([key, label]) => (
                  <Num key={key} label={label} value={year.bands[key]} onChange={(n) => setYear({ ...year, bands: { ...year.bands, [key]: n } })} />
                ))}
              </FormGrid>
            </div>
          </details>
        ) : null}
      </fieldset>
    </Card>
  );
}
