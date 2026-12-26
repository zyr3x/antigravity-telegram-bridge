---
name: live-sidecar-worktree-safety
description: Primary checkout is symlinked as the live plugin and triggers Sidecar auto-restart on rebuild.
metadata:
  type: operations
---

# Live Sidecar Auto-Reload & Worktree Safety

- **Recorded:** 2026-12-26
- **Fact:** `~/.gemini/config/plugins/telegram-bridge` symlinks directly to the primary repository checkout. `src/sidecar-daemon.mjs` polls `scripts/sidecar-daemon.mjs` `mtime` and exits cleanly so the supervisor restarts it automatically.
- **Consequence:** Rebuilding experimental or broken code on the primary checkout immediately restarts the live Telegram bot with that broken bundle.
- **Rule:** Keep the primary checkout on clean `main`. Run all feature, bugfix, and parallel multi-agent tasks inside isolated `git worktree`s (`feature/*`, `fix/*`, `docs/*`), then merge to `main` after `npm run check` passes.
