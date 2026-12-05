#!/usr/bin/env bash
# Cloud Agent install: prepare the monorepo on a Linux VM.
# Idempotent — safe to run repeatedly and against cached state.
set -euo pipefail

# This repo's package.json scripts and AGENTS.md invoke the Windows launcher
# `npm.cmd` (e.g. `npm.cmd run build -w @investment-tracker/web`). On Linux that
# binary does not exist, so install a tiny shim that forwards to `npm`. The shim
# lives on PATH and persists into the environment snapshot.
SHIM=/usr/local/bin/npm.cmd
if [ ! -x "$SHIM" ]; then
  if command -v sudo >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
    sudo tee "$SHIM" >/dev/null <<'SHIM_EOF'
#!/usr/bin/env bash
exec npm "$@"
SHIM_EOF
    sudo chmod +x "$SHIM"
  else
    # Fall back to a user-writable location that is on PATH.
    SHIM="$HOME/.local/bin/npm.cmd"
    mkdir -p "$(dirname "$SHIM")"
    cat > "$SHIM" <<'SHIM_EOF'
#!/usr/bin/env bash
exec npm "$@"
SHIM_EOF
    chmod +x "$SHIM"
  fi
fi

npm install
