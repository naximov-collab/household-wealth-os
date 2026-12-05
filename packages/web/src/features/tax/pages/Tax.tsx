import type { PersonId, TaxPersonInputs } from "@investment-tracker/core";
import { PhoneFold } from "@/shared/PhoneFold";
import {
  Field,
  FormGrid,
  checkboxClass,
  inputClass,
  moneyInputProps,
} from "@/shared/FormFields";
import {
  Card,
  CardHeader,
  Chip,
  Disclaimer,
  InfoTip,
  PageHeader,
  ProgressBar,
} from "@/shared/ui";
import { gbp, ratioPct } from "@/shared/format";
import { personLabel } from "@/shared/personLabels";
import { useTax } from "@/features/tax/state/TaxContext";
import { SectionTabs } from "@/shell/SectionTabs";

const PRIORITY_LABEL = { high: "High", medium: "Medium", low: "Low" } as const;

function PersonForm({
  person,
  readOnly,
  onChange,
}: {
  person: TaxPersonInputs;
  readOnly: boolean;
  onChange: (p: TaxPersonInputs) => void;
}) {
  function num(
    key: keyof TaxPersonInputs,
    label: string,
    hint?: string,
  ) {
    const v = person[key];
    if (typeof v !== "number") return null;
    return (
      <Field key={key} label={label} hint={hint}>
        <input
          {...moneyInputProps}
          className={inputClass}
          disabled={readOnly}
          value={v || ""}
          onChange={(e) =>
            onChange({ ...person, [key]: Number(e.target.value) || 0 })
          }
        />
      </Field>
    );
  }

  return (
    <Card className="mb-4">
      <CardHeader
        title={personLabel(person.person as PersonId)}
        meta="Your estimates · year to date or the full year"
      />
      <FormGrid>
        {num("employmentIncome", "Employment income", "£ gross salary through PAYE")}
        {num("isaSubscribed", "Paid into ISAs", "£ added this tax year")}
        {num("dividendIncome", "Dividends", "£ received outside ISAs and pensions")}
        {num("realisedCgt", "Share gains realised", "£ profit on shares sold this year")}
        {num("cryptoGains", "Crypto gains realised", "£ profit on coins sold or swapped")}
        {num("rentalProfit", "Rental profit", "£ rent less costs, a rough figure is fine")}
        {num("pensionContributions", "Pension contributions", "£ paid in this tax year")}
      </FormGrid>
    </Card>
  );
}

export function TaxPage() {
  const { inputs, report, isReadOnly, updatePerson, toggleChecklist, setInputs } =
    useTax();

  const people = inputs.byPerson.filter((p) => p.person !== "joint");

  return (
    <div>
      <PageHeader
        title="Tax"
        subtitle="How much of this year's allowances Alex and Sam have used, and what to do before 5 April."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone="accent">Tax year {report.taxYear}</Chip>
            <Disclaimer variant="chip" />
          </div>
        }
      />
      <SectionTabs section="tax" />

      <Card className="mb-5">
        <CardHeader
          title="Allowance headroom"
          meta="Fill in the figures below and the bars update"
          info={<InfoTip term="isa" />}
        />
        <ul className="space-y-4">
          {report.bars.map((b) => (
            <li key={b.id}>
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">
                  {personLabel(b.person)} · {b.label}
                </span>
                <span className="tabular text-xs text-[var(--color-muted)]">
                  {gbp(b.used, 0)} / {gbp(b.limit, 0)} ·{" "}
                  {b.remaining > 0
                    ? `${gbp(b.remaining, 0)} left`
                    : "used up"}
                </span>
              </div>
              <ProgressBar
                value={Math.max(2, b.usedRatio * 100)}
                tone={
                  b.tone === "over"
                    ? "negative"
                    : b.tone === "warn"
                      ? "warn"
                      : "accent"
                }
              />
              <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                {ratioPct(b.usedRatio * 100)} of limit
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mb-5">
        <CardHeader
          title="Before 5 April"
          meta="Tick things off as you go"
        />
        <ul className="space-y-3">
          {report.checklist.map((item) => {
            const done = inputs.checklistDone.includes(item.id);
            return (
              <li key={item.id}>
                <label className="flex gap-3 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface-muted)] px-3 py-3">
                  <input
                    type="checkbox"
                    className={`mt-0.5 ${checkboxClass}`}
                    checked={done}
                    disabled={isReadOnly}
                    onChange={() => toggleChecklist(item.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-semibold ${
                          done ? "text-[var(--color-muted)] line-through" : ""
                        }`}
                      >
                        {item.label}
                      </span>
                      <Chip
                        tone={
                          item.priority === "high"
                            ? "warn"
                            : item.priority === "medium"
                              ? "accent"
                              : "neutral"
                        }
                      >
                        {PRIORITY_LABEL[item.priority]}
                      </Chip>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--color-muted)]">
                      {item.detail}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </Card>

      {/* Inputs fold on a phone: the answer (headroom, checklist) comes first. */}
      <PhoneFold title="Allowance limits" hint="This year’s defaults — change only if HMRC does">
      <Card className="mb-5">
        <CardHeader
          title="Allowance limits"
          meta="This year's defaults · change them if HMRC does"
        />
        <FormGrid cols={4}>
          {(
            [
              ["personalAllowance", "Personal allowance"],
              ["dividendAllowance", "Dividend allowance"],
              ["cgtAnnualExempt", "Capital gains exempt amount"],
              ["isaAnnualLimit", "ISA limit"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label} hint="£ per tax year">
              <input
                {...moneyInputProps}
                className={inputClass}
                disabled={isReadOnly}
                value={inputs.allowances[key] || ""}
                onChange={(e) =>
                  setInputs({
                    ...inputs,
                    allowances: {
                      ...inputs.allowances,
                      [key]: Number(e.target.value) || 0,
                    },
                  })
                }
              />
            </Field>
          ))}
        </FormGrid>
      </Card>
      </PhoneFold>

      {people.map((p) => (
        <PhoneFold
          key={p.person}
          title={`${personLabel(p.person as PersonId)}’s figures`}
          hint="Income, ISA, dividends, gains, pension"
        >
          <PersonForm person={p} readOnly={isReadOnly} onChange={updatePerson} />
        </PhoneFold>
      ))}

      {report.notes.length > 0 ? (
        <Card>
          <CardHeader title="Notes" meta="Worked out from your figures" />
          <ul className="list-inside list-disc space-y-1 text-sm text-[var(--color-muted)]">
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
