---
name: plugin-vs-workspace-isolation
description: Strict boundary between end-user plugin surface and workspace-only multi-agent harness.
metadata:
  type: architecture
---

# Plugin Surface vs. Workspace Dev-Harness Isolation

- **Recorded:** 2026-12-26
- **End-User Plugin Surface (global on install):** `plugin.json`, `mcp_config.json`, `hooks.json`, `sidecars/telegram-listener/sidecar.json`, `skills/telegram-bridge/SKILL.md`, `scripts/*.mjs`, `assets/`. Anything in root `rules/` or root `skills/` is loaded globally for every user who installs **Bridge for Telegram**.
- **Workspace-Only Dev Harness:** `PROJECT_MAP.md`, `.agents/**`, `.claude/**`, `CLAUDE.md -> .agents/AGENTS.md`. Loaded strictly when developing inside this repository — zero leak into end-user plugin installs.
- **Hard Ban:** Never create a `rules/` directory at the repository root (leaks globally to end users), never create a root `AGENTS.md` (fails `agy plugin validate --strict .` with warning `never loaded: plugins load rules only from rules/`), and never add internal developer skills under root `skills/`. Put the workspace entry point in `.agents/rules/00-workspace-entrypoint.md`.
