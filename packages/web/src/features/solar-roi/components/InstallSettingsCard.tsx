import type { SolarRoiConfig } from "@investment-tracker/core";
import {
  Field,
  FormGrid,
  inputClass,
  moneyInputProps,
  selectClass,
} from "@/shared/FormFields";
import { Button, Card, CardHeader, InfoTip } from "@/shared/ui";

export function InstallSettingsCard({
  config,
  cpiSource,
  isReadOnly,
  onChange,
  onSave,
  onReseed,
}: {
  config: SolarRoiConfig;
  cpiSource: string;
  isReadOnly: boolean;
  onChange: (patch: Partial<SolarRoiConfig>) => void;
  onSave: () => void;
  onReseed: () => void;
}) {
  return (
    <Card className="mb-4">
      <CardHeader
        title="Install settings"
        meta={`Inflation from ${cpiSource}`}
        info={<InfoTip term="cpi" />}
        action={
          !isReadOnly ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={onReseed}>
                Reload Octopus history
              </Button>
              <Button size="sm" onClick={onSave}>
                Save settings
              </Button>
            </div>
          ) : null
        }
      />
      <FormGrid cols={3} className="min-w-0">
        <Field label="Install cost" hint="£ paid for the solar panels and battery">
          <input
            {...moneyInputProps}
            step={100}
            min={0}
            className={inputClass}
            disabled={isReadOnly}
            value={config.capexGbp}
            onChange={(e) =>
              onChange({ capexGbp: Number(e.target.value) || 0 })
            }
          />
        </Field>
        <Field label="Install date" hint="The day the system went live">
          <input
            type="date"
            className={inputClass}
            disabled={isReadOnly}
            value={config.installDate.slice(0, 10)}
            onChange={(e) => onChange({ installDate: e.target.value })}
          />
        </Field>
        <Field
          label="Install month"
          hint="It is only part solar, so it can skew the average"
        >
          <select
            className={selectClass}
            disabled={isReadOnly}
            value={config.skipPartialInstallMonth === false ? "include" : "skip"}
            onChange={(e) =>
              onChange({ skipPartialInstallMonth: e.target.value === "skip" })
            }
          >
            <option value="skip">Skip it and count from the next full month</option>
            <option value="include">Include it</option>
          </select>
        </Field>
      </FormGrid>
      <p className="mt-3 text-xs leading-relaxed text-[var(--color-muted)]">
        Each month&apos;s saving is the bill you would have paid before the
        install, uprated for inflation, minus what you actually paid. When
        import, gas, and export are all entered, the net bill is import + gas −
        export; otherwise the net figure you type is used. Gas counts on
        purpose, because this is the whole energy bill. Tariff and habit changes
        are absorbed into the figure, so treat it as a household estimate rather
        than an exact measurement. Loaded Octopus months can be edited, or
        reloaded once new months settle.
      </p>
    </Card>
  );
}
