import { useEffect, useMemo, useState } from "react";
import {
  clearActivity,
  downloadActivityJson,
  formatDuration,
  getActivityStore,
  pathLabel,
  pullActivityFromDisk,
  setActivityEnabled,
  subscribeActivity,
  summariseActivity,
  type ActivityEvent,
  type ActivityStore,
} from "@/features/settings/lib/activityLog";
import { Button, Card, CardHeader, Chip, PageHeader } from "@/shared/ui";

function typeLabel(type: ActivityEvent["type"]): string {
  switch (type) {
    case "page":
      return "Opened";
    case "leave":
      return "Left";
    case "click":
      return "Tapped";
    case "change":
      return "Changed";
    case "search":
      return "Searched";
    case "scrub":
      return "Chart";
    case "hide":
      return "Hid tab";
    case "show":
      return "Back";
    case "idle":
      return "Idle";
    case "resume":
      return "Resumed";
    default:
      return type;
  }
}

function formatWhen(t: number): string {
  return new Date(t).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function ActivityPage() {
  const [store, setStore] = useState<ActivityStore>(() => getActivityStore());
  const [diskNote, setDiskNote] = useState<string | null>(null);

  useEffect(() => subscribeActivity(setStore), []);

  const summary = useMemo(
    () => summariseActivity(store.events),
    [store.events],
  );
  const recent = store.events.slice(-120).reverse();
  const maxMs = Math.max(1, ...summary.pageTime.map((p) => p.ms));

  async function onPullDisk() {
    const n = await pullActivityFromDisk();
    setDiskNote(
      n > 0
        ? `Added ${n} event${n === 1 ? "" : "s"} from the on-disk file.`
        : "No extra events on disk (or the disk API is not running).",
    );
  }

  return (
    <div>
      <PageHeader
        title="Activity"
        subtitle="Which pages you use and for how long. Kept on this device only, to help improve the app."
        meta={
          <Chip tone={store.enabled ? "accent" : "warn"}>
            {store.enabled ? "Recording" : "Paused"}
          </Chip>
        }
      />

      <Card className="mb-4 max-w-3xl">
        <CardHeader
          title="This device"
          meta={`${store.events.length.toLocaleString()} events stored · last 7 days below`}
        />
        <p className="mb-3 text-sm leading-relaxed text-[var(--color-muted)]">
          Pages, time spent, taps, filters, and chart drags are recorded.
          Pound amounts, search text, and account names are not. The log is
          not part of your encrypted household backup.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setActivityEnabled(!store.enabled)}
          >
            {store.enabled ? "Pause" : "Resume"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => downloadActivityJson(store)}
            disabled={store.events.length === 0}
          >
            Download JSON
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void onPullDisk()}>
            Merge from disk
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (confirm("Clear the activity log on this device?")) {
                clearActivity();
              }
            }}
            disabled={store.events.length === 0}
          >
            Clear
          </Button>
        </div>
        {diskNote ? (
          <p className="mt-3 text-xs text-[var(--color-muted)]">{diskNote}</p>
        ) : null}
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-2 max-w-3xl">
        <Card>
          <CardHeader title="Time on pages" meta="Last 7 days" />
          {summary.pageTime.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">
              Visit a few pages — time appears after you leave them.
            </p>
          ) : (
            <ul className="space-y-2">
              {summary.pageTime.slice(0, 12).map((p) => (
                <li key={p.path}>
                  <div className="mb-0.5 flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-[var(--color-ink)]">
                      {p.label}
                    </span>
                    <span className="tabular text-xs text-[var(--color-muted)]">
                      {formatDuration(p.ms)} · {p.visits} visit
                      {p.visits === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-accent)]"
                      style={{ width: `${Math.max(4, (p.ms / maxMs) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="What you tap" meta="Last 7 days" />
          <p className="mb-3 text-xs text-[var(--color-muted)]">
            {summary.searches} search
            {summary.searches === 1 ? "" : "es"} · {summary.scrubs} chart
            drag{summary.scrubs === 1 ? "" : "s"} · {summary.eventCount} events
          </p>
          {summary.clicks.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">
              Buttons, tabs, and filters you use will show up here.
            </p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {summary.clicks.map((c) => (
                <li
                  key={c.name}
                  className="flex items-baseline justify-between gap-3"
                >
                  <span className="min-w-0 truncate text-[var(--color-ink-secondary)]">
                    {c.name}
                  </span>
                  <span className="tabular shrink-0 text-xs font-semibold text-[var(--color-ink)]">
                    {c.n}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="max-w-3xl">
        <CardHeader
          title="Recent activity"
          meta="Newest first · amounts and names are never recorded"
        />
        {recent.length === 0 ? (
          <p className="text-sm text-[var(--color-muted)]">
            Nothing recorded yet.
          </p>
        ) : (
          <div className="data-table-wrap -mx-1 overflow-x-auto">
            <table className="data-table w-full min-w-[28rem] text-left text-sm">
              <thead className="text-xs text-[var(--color-muted)]">
                <tr>
                  <th className="px-2 py-1.5 font-semibold">When</th>
                  <th className="px-2 py-1.5 font-semibold">What</th>
                  <th className="px-2 py-1.5 font-semibold">Where</th>
                  <th className="px-2 py-1.5 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((e) => (
                  <tr key={e.id} className="border-t border-[var(--color-line)]">
                    <td className="whitespace-nowrap px-2 py-1.5 tabular text-[11px] text-[var(--color-muted)]">
                      {formatWhen(e.t)}
                    </td>
                    <td className="px-2 py-1.5 text-xs font-medium">
                      {typeLabel(e.type)}
                      {e.ms ? (
                        <span className="ml-1 font-normal text-[var(--color-muted)]">
                          {formatDuration(e.ms)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-1.5 text-xs text-[var(--color-ink-secondary)]">
                      {pathLabel(e.path)}
                    </td>
                    <td className="max-w-[16rem] truncate px-2 py-1.5 text-xs text-[var(--color-muted)]">
                      {[e.name, e.kind, e.vp, e.demo ? "demo" : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
