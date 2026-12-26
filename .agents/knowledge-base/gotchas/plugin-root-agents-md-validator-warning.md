---
title: Plugin-Root AGENTS.md Triggers Strict Validator Warning
updated: 2026-12-26
tags:
  - gotcha
  - marketplace
  - plugin-validation
  - multi-agent
---

# Gotcha: Why Root `AGENTS.md` Fails `agy plugin validate --strict .`

**Verified:** 2026-12-26 via `agy plugin validate --strict --json .`

## Symptom

Placing a developer `AGENTS.md` file directly at the root of a repository containing `plugin.json` causes `agy plugin validate --strict .` (`npm run check`) to fail with:

```
⚠ AGENTS.md: never loaded: plugins load rules only from rules/. Move it to rules/AGENTS.md
Error: validation failed in strict mode: 1 warning
```

Moving developer rules into root `rules/AGENTS.md` would be **worse**, because plugin-root `rules/` ships globally to every end user who installs **Bridge for Telegram**.

## Solution Used in This Repo

1. **Workspace entry point lives in `.agents/rules/00-workspace-entrypoint.md`** (`trigger: always_on`) — Antigravity loads `.agents/rules/*.md` automatically across this workspace only, while `agy plugin validate --strict .` reports `rules: 0` and **0 warnings**.
2. **Claude Code entry point uses `CLAUDE.md -> .agents/AGENTS.md`** plus `.claude/{rules,skills,commands} -> ../.agents/{rules,skills,workflows}` (created via `agents-symlink-sync`, which preserves an existing `CLAUDE.md` symlink).
3. **Never create a root `AGENTS.md` or root `rules/` directory** in this repository.

- **Related:** [[ADR-004-multi-agent-dev-architecture]]
