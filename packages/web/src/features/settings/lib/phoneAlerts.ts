/**
 * Phone notifications (Web Push) — this device's subscription. The Worker
 * sends Market scan changes and your own price rules; `public/sw.js` shows them.
 */

import { apiBase } from "@/shared/apiBase";

type PhoneAlertSupport =
  | "ok"
  /** iPhone / iPad in a browser tab: Web Push needs the Home Screen app. */
  | "needs-home-screen"
  | "unsupported";

export type PushStatus = {
  configured: boolean;
  subscribed: boolean;
  devices: number;
};

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function phoneAlertSupport(): PhoneAlertSupport {
  if (isIos() && !isStandalone()) return "needs-home-screen";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  return "ok";
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** Keep the worker current on every Live open once notifications were turned on. */
export function refreshPushWorker(): void {
  if (!import.meta.env.PROD || phoneAlertSupport() !== "ok") return;
  if (Notification.permission !== "granted") return;
  void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (phoneAlertSupport() !== "ok") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  const bin = atob(padded + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers: { Accept: "application/json", "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchPushStatus(): Promise<PushStatus> {
  const sub = await currentSubscription().catch(() => null);
  const q = sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : "";
  return apiJson<PushStatus>(`/api/push/status${q}`);
}

/**
 * Must run straight from a tap: iOS only shows the permission prompt inside a
 * user gesture, so the permission request is the first await.
 */
export async function enablePhoneAlerts(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Notifications are blocked for this app. Allow them in the phone's Settings → Notifications → Wealth OS."
        : "Notifications were not allowed.",
    );
  }
  const { publicKey } = await apiJson<{ publicKey: string }>("/api/push/key");
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64urlToBytes(publicKey),
    });
  }
  await apiJson("/api/push/subscription", {
    method: "PUT",
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
}

export async function disablePhoneAlerts(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await apiJson("/api/push/subscription", {
    method: "DELETE",
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
  await sub.unsubscribe().catch(() => false);
}

export async function sendTestAlert(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) throw new Error("Turn notifications on for this device first.");
  await apiJson("/api/push/test", {
    method: "POST",
    body: JSON.stringify({ subscription: sub.toJSON() }),
  });
}

// ── fired alerts (shared with the Alerts page) ───────────────────────────

export type FiredAlert = {
  id: string;
  symbol: string;
  kind: string;
  message: string;
  fired_at: string;
  read_at: string | null;
};

export async function fetchFiredAlerts(): Promise<{ items: FiredAlert[]; unread: number }> {
  return apiJson("/api/alerts");
}

export async function markAlertRead(id: string): Promise<void> {
  await apiJson(`/api/alerts/${encodeURIComponent(id)}/read`, { method: "PATCH" });
}
