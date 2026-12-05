/** Fired after shared disk pull updates localStorage (no full page reload). */
export const REMOTE_SYNC_EVENT = "wealth-os-remote-sync";

export function notifyRemoteSync(keys?: string[]): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(REMOTE_SYNC_EVENT, { detail: { keys } }),
  );
}

/** True when the pull touched one of these bags (or the event listed no keys). */
export function remoteKeysTouched(e: Event, ...want: string[]): boolean {
  const keys = (e as CustomEvent<{ keys?: string[] }>)?.detail?.keys;
  if (!keys) return true;
  return want.some((k) => keys.includes(k));
}
