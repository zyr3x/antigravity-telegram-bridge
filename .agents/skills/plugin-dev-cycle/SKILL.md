---
name: plugin-dev-cycle
description: >-
  Workspace-internal developer loop for building, testing, validating, and
  debugging Bridge for Telegram (Sidecar, Hooks, MCP Server, Dashboard UI)
  without breaking the live plugin or guessing runtime state.
---

# Plugin Dev & Debug Cycle (`antigravity-telegram-bridge`)

Workspace-only developer skill (never placed in plugin-root `skills/`). Activate when editing source code, diagnosing live Telegram/Sidecar/Hook bugs, or preparing a build for merge/release.

## 1. Pre-Edit Checklist

1. Confirm you are in an isolated `git worktree` (not dirtying clean `main` where the live Sidecar runs).
2. Read `PROJECT_MAP.md` and check `.agents/knowledge-base/gotchas/` for the module you are modifying.
3. Verify exact file contents and line ranges before editing.

## 2. Never Diagnose Without Logs (Runtime Inspection)

Before hypothesizing root causes for Sidecar, Hook, or MCP issues, inspect live `PLUGIN_DATA`:

1. Locate `PLUGIN_DATA`:
   - Check `~/.gemini/.telegram-bridge-datadir` (pointer file written by `src/core/paths.mjs`), or fallback `~/.gemini/antigravity/plugin_data/telegram-bridge`.
2. Inspect non-secret runtime diagnostics (never print `config.json` tokens):
   - **Daemon & poller state:** inspect `state.json` fields `daemon` (`pid`, `owner`, `status`, `lastHeartbeat`, `lastError`), `offset`, `sessions`, and `poller.lock.json`.
   - **Recent events feed:** tail the last 30 lines of `events.jsonl` (`kind`, `direction`, `summary`, `conversationId`).
3. For isolated reproduction, run unit/integration tests with an ephemeral `TG_BRIDGE_DATA_DIR` temp directory (`node --test tests/*.test.mjs`).

## 3. Build, Test & Strict Validation Loop

Run the single-integrator verification sequence after source edits:

```bash
npm run build      # Compiles src/ui/* + docs/view.html -> src/ui/generated-html.mjs, and bundles scripts/*.mjs
npm test           # Runs node --test tests/*.test.mjs (real module behavior, no duplicated logic)
npm run validate   # Runs agy plugin validate --strict . (must report 0 errors, 0 warnings)
```

Or run the full combined gate:

```bash
npm run check
```

Verify CI bundle consistency (matches `.github/workflows/validate.yml`):

```bash
npm run build && git diff --exit-code scripts/ src/ui/generated-html.mjs
```

## 4. Verifying Live Sidecar Auto-Reload on `main`

Only after merging validated changes onto `main` (the primary checkout symlinked at `~/.gemini/config/plugins/telegram-bridge`):

1. Run `npm run check` on `main`.
2. Wait 3–5 seconds for `src/sidecar-daemon.mjs` (`hasBundleUpdatedOnDisk`) to detect the updated `scripts/sidecar-daemon.mjs` `mtime` and exit cleanly so Antigravity's supervisor restarts it.
3. Verify in `PLUGIN_DATA/state.json`:
   - `daemon.status === "running"` (or `"idle"`/`"unconfigured"` if not paired)
   - `daemon.lastError === null`
   - `daemon.lastHeartbeat` refreshed within the last 30 seconds
   - `poller.lock.json` `pid` matches `daemon.pid` with `owner === "sidecar"`
4. If MCP server code (`src/mcp-server.mjs`) or `ui://` Dashboard changed, note that Antigravity picks up new MCP bundles on MCP server restart / plugin reload.

## 5. Hygiene Gate Before Commit

Confirm zero private leaks or AI attribution trailers:

```bash
git status -s
git diff --stat
```
