import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import App from "@/app/App";
import { startLocalDiskSync } from "@/features/sync/localDiskSync";

async function boot() {
  // Hydrate from on-disk file (if dev/preview API is up) before React mounts state
  await startLocalDiskSync();

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
