import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  Card,
  CardHeader,
  Chip,
  FilterBar,
  FilterPill,
  InfoTip,
  PageHeader,
} from "@/shared/ui";
import {
  applyLiveBackupPayload,
  decryptBackup,
  downloadBackupJson,
  encryptBackup,
  parseBackupJson,
} from "@/features/settings/lib/backup";
import {
  checkDiskAvailable,
  getDiskSyncStatus,
  pullFromDisk,
  pushToDisk,
  subscribeDiskSync,
} from "@/features/sync/localDiskSync";
import type { DiskSyncStatus } from "@/features/sync/syncKeys";
import { sizeAdjustmentReviews } from "@/features/markets/lib/holdingOverrides";
import { usePortfolio } from "@/features/markets/state/PortfolioContext";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useBanking } from "@/features/banking/state/BankingContext";
import { useCashflow } from "@/features/cashflow/state/CashflowContext";
import { useTax } from "@/features/tax/state/TaxContext";
import { useWealth } from "@/features/wealth/WealthContext";
import { APP_VERSION } from "@/features/settings/lib/changelog";
import {
  HOUSEHOLD_GUIDE_DRIVE_URL,
  HOUSEHOLD_GUIDE_PATH,
} from "@/features/settings/lib/householdGuide";
import { SharedSyncCard } from "@/features/settings/components/SharedSyncCard";
import { AiProviderCard } from "@/features/settings/components/AiProviderCard";
import { ServerDataCard } from "@/features/settings/components/ServerDataCard";
import { PhoneAlertsCard } from "@/features/settings/components/PhoneAlertsCard";
import { BackupCard } from "@/features/settings/components/BackupCard";
import { LiveResetCards } from "@/features/settings/components/LiveResetCards";

export function SettingsPage() {
  const { dataMode, isDemo, setDataMode } = useAppMode();
  const { clearLiveWealth, isReadOnly } = useWealth();
  const { holdingOverrides, clearHoldingOverride, refreshPrices, snapshot } =
    usePortfolio();
  const reviewKeys = new Set(
    sizeAdjustmentReviews(snapshot?.holdings ?? [], holdingOverrides).map((r) => r.key),
  );
  const { clearLiveCashflow } = useCashflow();
  const { clearLiveBanking } = useBanking();
  const { clearLiveTax } = useTax();

  const [passphrase, setPassphrase] = useState("");
  const [restorePass, setRestorePass] = useState("");
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupErr, setBackupErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [disk, setDisk] = useState<DiskSyncStatus>(() => getDiskSyncStatus());

  useEffect(() => {
    void checkDiskAvailable();
    return subscribeDiskSync(setDisk);
  }, []);

  async function handleExport() {
    if (isDemo) return;
    setBackupErr(null);
    setBackupMsg(null);
    setBusy(true);
    try {
      const file = await encryptBackup(passphrase);
      downloadBackupJson(file);
      setBackupMsg("Backup downloaded. Keep the passphrase somewhere safe.");
    } catch (e) {
      setBackupErr(
        e instanceof Error
          ? e.message
          : "Could not create the backup. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFile(file: File) {
    if (isDemo) return;
    setBackupErr(null);
    setBackupMsg(null);
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      const payload = await decryptBackup(restorePass, parsed);
      if (
        !confirm(
          "Restore this backup? It replaces the Live data in this browser: markets, property, debts, cashflow, bank accounts, and tax.",
        )
      ) {
        setBusy(false);
        return;
      }
      applyLiveBackupPayload(payload);
      await pushToDisk("merge", { force: true });
      setBackupMsg("Backup restored and saved. Reloading…");
      window.setTimeout(() => window.location.reload(), 600);
    } catch (e) {
      setBackupErr(
        e instanceof Error
          ? e.message
          : "Could not read that backup. Check the passphrase and try again.",
      );
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleDiskSave() {
    if (isDemo) return;
    setBackupErr(null);
    setBackupMsg(null);
    setBusy(true);
    try {
      const ok = await pushToDisk("merge", { force: true });
      setBackupMsg(
        ok
          ? "Saved to the shared household store."
          : "Could not reach the shared store. Check it is running and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDiskLoad() {
    if (isDemo) return;
    setBackupErr(null);
    setBackupMsg(null);
    setBusy(true);
    try {
      if (
        !confirm(
          "Pull the shared copy? It replaces the Live data in this browser.",
        )
      ) {
        setBusy(false);
        return;
      }
      const { ok } = await pullFromDisk("replace");
      if (ok) {
        setBackupMsg("Shared copy pulled. Reloading…");
        window.setTimeout(() => window.location.reload(), 600);
      } else {
        setBackupErr(
          "Could not pull the shared copy. Check the connection and try again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function switchToLive() {
    if (isDemo) {
      if (
        !confirm(
          "Switch to Live? This device will show your real household numbers again.",
        )
      ) {
        return;
      }
    }
    setDataMode("live");
  }

  const corrections = (
    <Card className="mb-4 max-w-xl">
      <CardHeader
        title="Holding corrections"
        meta="Your fixes to imported holdings"
      />
      {holdingOverrides.overrides.length === 0 ? (
        <p className="text-sm text-[var(--color-muted)]">
          No corrections yet. On{" "}
          <Link
            to="/markets"
            className="font-semibold text-[var(--color-accent)] hover:underline"
          >
            Investments
          </Link>
          , open a holding’s purchases to fix a wrong Hargreaves Lansdown
          quantity or price ticker.
        </p>
      ) : (
        <ul className="space-y-2 text-sm">
          {holdingOverrides.overrides.map((o) => (
            <li
              key={o.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {o.displayName || o.stock}{" "}
                  <span className="text-xs font-normal text-[var(--color-muted)]">
                    {o.owner} · {o.account}
                  </span>
                  {reviewKeys.has(o.key) ? (
                    <Chip tone="warn" className="ml-1.5 align-middle">
                      Review adjustment
                    </Chip>
                  ) : null}
                </p>
                <p className="text-xs text-[var(--color-muted)]">
                  {[
                    o.yahooTicker && `ticker ${o.yahooTicker}`,
                    o.heldQty != null && `quantity ${o.heldQty}`,
                    o.heldCost != null && `cost £${o.heldCost}`,
                    o.gbpPerShare != null && `£${o.gbpPerShare}/share`,
                    o.marketValueGbp != null && `value £${o.marketValueGbp}`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "custom"}
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                aria-label={`Remove correction for ${o.displayName || o.stock}`}
                onClick={() => {
                  clearHoldingOverride(o.key);
                  void refreshPrices();
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  const moreRows = [
    { to: HOUSEHOLD_GUIDE_PATH, label: "Household guide", hint: "How we use the site day to day" },
    { to: "/settings/policy", label: "Strategy", hint: "30-day clock, deploy target, conviction names" },
    { to: "/settings/categories", label: "Spend categories", hint: "Rename, merge or delete" },
    { to: "/whats-new", label: "What’s new", hint: `Version ${APP_VERSION} is running here` },
    { to: "/settings/activity", label: "Activity", hint: "Where time goes · this device only" },
  ];

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Sync, phone alerts, backup, and the household’s rules."
      />

      {/* Everyday controls first. */}
      <SharedSyncCard
        disk={disk}
        busy={busy}
        isDemo={isDemo}
        onPush={() => void handleDiskSave()}
        onPull={() => void handleDiskLoad()}
      />

      <PhoneAlertsCard />

      <Card className="mb-4 max-w-xl">
        <CardHeader
          title="Data mode"
          meta="Demo and Live are kept completely separate"
        />
        <p className="mb-4 text-sm leading-relaxed text-[var(--color-muted)]">
          <strong>Live</strong> <InfoTip term="liveMode" /> is your real
          household data. <strong>Demo</strong> <InfoTip term="demoMode" /> is a
          sample household that is safe to show anyone.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Data mode">
            <FilterBar>
              <FilterPill active={!isDemo} onClick={switchToLive}>
                Live
              </FilterPill>
              <FilterPill active={isDemo} onClick={() => setDataMode("demo")}>
                Demo
              </FilterPill>
            </FilterBar>
          </div>
          <Chip tone={isDemo ? "warn" : "accent"}>
            {dataMode === "demo" ? "Demo" : "Live"} is on
          </Chip>
        </div>
      </Card>

      <BackupCard
        passphrase={passphrase}
        onPassphraseChange={setPassphrase}
        restorePass={restorePass}
        onRestorePassChange={setRestorePass}
        fileRef={fileRef}
        isReadOnly={isReadOnly}
        busy={busy}
        message={backupMsg}
        error={backupErr}
        onExport={() => void handleExport()}
        onImportFile={(f) => void handleImportFile(f)}
      />

      {/* Pages that used to be one card each — now one list of rows. */}
      <Card padding={false} className="mb-4 max-w-xl overflow-hidden">
        <p className="px-3.5 pb-1 pt-3 text-sm font-semibold sm:px-4">More settings</p>
        <ul className="divide-y divide-[var(--color-line)]">
          {moreRows.map((row) => (
            <li key={row.to}>
              <Link
                to={row.to}
                className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2 hover:bg-[var(--color-surface-muted)] active:bg-[var(--color-surface-muted)] sm:px-4"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-[var(--color-ink)]">
                    {row.label}
                  </span>
                  <span className="block truncate text-xs text-[var(--color-muted)]">
                    {row.hint}
                  </span>
                </span>
                <span aria-hidden className="shrink-0 text-[var(--color-muted)]">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {HOUSEHOLD_GUIDE_DRIVE_URL.trim() ? (
          <a
            href={HOUSEHOLD_GUIDE_DRIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center border-t border-[var(--color-line)] px-3.5 text-xs font-semibold text-[var(--color-accent)] hover:underline sm:px-4"
          >
            Household guide on Google Drive
          </a>
        ) : null}
      </Card>

      {/* Rarely needed: folded so the page stays short on a phone. */}
      <details className="group max-w-xl">
        <summary className="mb-3 flex min-h-11 cursor-pointer list-none items-center justify-between rounded-[var(--radius-card)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3.5 text-sm font-semibold shadow-[var(--shadow-card)] sm:px-4 [&::-webkit-details-marker]:hidden">
          Advanced
          <span
            aria-hidden
            className="text-[var(--color-muted)] transition-transform group-open:rotate-90"
          >
            ›
          </span>
        </summary>
        <AiProviderCard />
        <ServerDataCard />
        {corrections}
        <LiveResetCards
          isReadOnly={isReadOnly}
          onClearWealth={clearLiveWealth}
          onClearCashflow={clearLiveCashflow}
          onClearBanking={clearLiveBanking}
          onClearTax={clearLiveTax}
        />
        <Card className="max-w-xl">
          <CardHeader title="Install and access" meta="Phone, tablet, and desktop" />
          <ul className="space-y-2 text-sm text-[var(--color-muted)]">
            <li>
              On iPhone: Safari → Share → Add to Home Screen. Phone alerts only
              work from the Home Screen app.
            </li>
            <li>Prices and household sync use the same address as this page.</li>
            <li>Sign-in is limited to Alex and Sam.</li>
          </ul>
        </Card>
      </details>
    </div>
  );
}
