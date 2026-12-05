/** Same-origin in production (Worker serves SPA + API). Optional override in dev. */
export function apiBase(): string {
  const explicit = import.meta.env.VITE_API_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  return "";
}

export function isCloudSync(): boolean {
  return import.meta.env.PROD;
}
