/**
 * Phone notifications — turn on for this device, send a test. What is sent:
 * Market scan changes and your own price rules. Shown on Settings and at the
 * top of the Alerts page.
 */

import { useCallback, useEffect, useState } from "react";
import {
  disablePhoneAlerts,
  enablePhoneAlerts,
  fetchPushStatus,
  phoneAlertSupport,
  sendTestAlert,
  type PushStatus,
} from "@/features/settings/lib/phoneAlerts";
import { useAppMode } from "@/features/settings/state/AppModeContext";
import { useToast } from "@/features/settings/state/ToastContext";
import { Button, Card, CardHeader, Chip } from "@/shared/ui";

export function PhoneAlertsCard({ className = "mb-4 max-w-xl" }: { className?: string }) {
  const { isDemo } = useAppMode();
  const { showToast } = useToast();
  const support = phoneAlertSupport();
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (isDemo || !import.meta.env.PROD) return;
    try {
      setStatus(await fetchPushStatus());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not reach the site");
    }
  }, [isDemo]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function run(label: string, fn: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await fn();
      showToast({ title: done, tone: "success" });
      await reload();
    } catch (e) {
      showToast({
        title: `${label} failed`,
        detail: e instanceof Error ? e.message : "Something went wrong",
        tone: "warn",
      });
    } finally {
      setBusy(false);
    }
  }

  const on = status?.subscribed === true;

  return (
    <Card className={className}>
      <CardHeader
        title="Phone alerts"
        meta="Market scan changes and your own price rules · checked on weekdays"
        action={
          status ? (
            <Chip tone={on ? "positive" : "neutral"}>
              {on ? "On for this device" : "Off on this device"}
            </Chip>
          ) : undefined
        }
      />
      {isDemo ? (
        <p className="text-sm text-[var(--color-muted)]">
          Demo does not send notifications. Switch to Live to turn them on.
        </p>
      ) : !import.meta.env.PROD ? (
        <p className="text-sm text-[var(--color-muted)]">
          Notifications come from the live site. Open finances.example.com to turn them on.
        </p>
      ) : support === "needs-home-screen" ? (
        <p className="text-sm text-[var(--color-muted)]">
          On iPhone, alerts only work from the Home Screen app. In Safari tap
          Share → Add to Home Screen, open Wealth OS from that icon, then come
          back here.
        </p>
      ) : support === "unsupported" ? (
        <p className="text-sm text-[var(--color-muted)]">
          This browser cannot receive notifications.
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-[var(--color-muted)]">
            A notification arrives when a share joins the Market scan list,
            when one of your holdings falls to the bottom 30% for momentum, and
            when one of your own price rules fires. Each change is sent once.
            Tapping it opens that share, or Ideas when several change at once.
            Candidates to check, not advice.
          </p>
          {loadError ? (
            <p className="mb-3 text-xs text-[var(--color-warn)]" role="status">
              {loadError}
            </p>
          ) : null}
          {status && !status.configured ? (
            <p className="mb-3 text-xs text-[var(--color-warn)]" role="status">
              Notifications are not set up on the site yet.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {on ? (
              <>
                <Button
                  disabled={busy}
                  onClick={() => void run("Test", sendTestAlert, "Test sent — check this device")}
                >
                  Send a test
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run("Turning off", disablePhoneAlerts, "Alerts off for this device")
                  }
                >
                  Turn off here
                </Button>
              </>
            ) : (
              <Button
                disabled={busy || status?.configured === false}
                onClick={() =>
                  void run("Turning on", enablePhoneAlerts, "Alerts on for this device")
                }
              >
                Turn on alerts on this device
              </Button>
            )}
          </div>
          {status && status.devices > 0 ? (
            <p className="mt-3 text-[11px] text-[var(--color-muted)]">
              {status.devices === 1 ? "1 device gets" : `${status.devices} devices get`} household
              alerts.
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}
