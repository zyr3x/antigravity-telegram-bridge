---
description: Worktree isolation, live Sidecar safety, and minified bundle conflict prevention for parallel agents.
trigger: always_on
---

# Worktree & Live Plugin Safety

## Live Sidecar Host Constraint

- The primary repository checkout is symlinked at `~/.gemini/config/plugins/telegram-bridge`.
- `src/sidecar-daemon.mjs` (`hasBundleUpdatedOnDisk`, L31-L38) checks `scripts/sidecar-daemon.mjs` `mtime` on every loop iteration and exits (`0`) so Antigravity's supervisor (`restart_policy: "always"`) auto-restarts it on rebuild.
- Editing or rebuilding half-finished code directly on the primary checkout can immediately break or flap the live Telegram bot.

## Branch & Worktree Rules

1. **Keep primary checkout on clean `main`:** Treat the primary checkout as the stable live-plugin host. Only fast-forward merge validated commits onto `main` (or make tiny, immediately-verified local hotfixes when explicitly requested).
2. **Use isolated `git worktree`s for all features & parallel work:**
   - Branch naming: `feature/<slug>`, `fix/<slug>`, `docs/<slug>`.
   - Example: `git worktree add ../antigravity-telegram-bridge-wt-<slug> -b feature/<slug> main`.
   - When running Antigravity `/swarm` or concurrent chats, assign each author worker an isolated worktree/share workspace and non-overlapping source files.
3. **Single-Integrator Build Rule (Bundle Conflict Prevention):**
   - Parallel workers edit **only source files** (`src/core/*`, `src/ui/*`, `src/*.mjs`, `docs/*`, `tests/*`).
   - Parallel workers do **not** race to rebuild `scripts/*.mjs` or `src/ui/generated-html.mjs` across branches.
   - One integrator merges/rebases all slices onto the target branch and runs `npm run build && npm run check`.
4. **Rebasing & Merge Conflicts on Minified Bundles:**
   - **Never** manually resolve conflict markers inside `scripts/mcp-server.mjs`, `scripts/sidecar-daemon.mjs`, `scripts/hook-runner.mjs`, or `src/ui/generated-html.mjs`.
   - Resolve conflicts in `src/` and `docs/view.html`, run `npm run build`, verify `npm run check`, and stage the cleanly regenerated bundles.
5. **Post-Merge Verification on `main`:**
   - After merging to `main`, run `npm run check` and confirm the live Sidecar (`PLUGIN_DATA/state.json` → `daemon.status === "running"`, `lastError === null`) picks up the updated bundle cleanly.
