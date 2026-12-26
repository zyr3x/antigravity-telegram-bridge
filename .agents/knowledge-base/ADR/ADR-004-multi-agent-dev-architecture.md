---
id: ADR-004
title: Multi-Agent Dev Harness Isolation and Worktree Parallelism
status: Accepted
date: 2026-12-26
tags:
  - adr
  - multi-agent
  - worktree
  - isolation
---

# ADR-004: Multi-Agent Dev Harness Isolation and Worktree Parallelism

## Context

`antigravity-telegram-bridge` is simultaneously:
1. A public Antigravity Marketplace plugin whose root `skills/`, `hooks.json`, `mcp_config.json`, `sidecars/`, and any root `rules/` load globally for end users.
2. A live plugin symlinked locally at `~/.gemini/config/plugins/telegram-bridge` whose Sidecar auto-restarts whenever `scripts/sidecar-daemon.mjs` changes on disk.
3. Actively developed across parallel Antigravity chats, subagents, `/swarm` workers, and Claude Code sessions.

Mixing developer rules into the plugin surface would leak internal instructions into every end user's prompt budget, while editing concurrently in the primary checkout would break the live bot and cause merge conflicts in minified bundles.

## Decision

1. **Strict Surface Isolation:** Place 100% of developer/multi-agent instructions in `PROJECT_MAP.md`, `.agents/{AGENTS.md,rules,memory,knowledge-base,features,workflows,skills}/`, and relative symlinks `.claude/*` + `CLAUDE.md -> .agents/AGENTS.md` (via `agents-symlink-sync`). Never create root `rules/`, root `AGENTS.md` (see [[plugin-root-agents-md-validator-warning]]), or internal dev skills under root `skills/`.
2. **Clean `main` + Isolated Worktrees:** Keep the primary symlinked checkout on clean `main`. Run all feature/fix and parallel agent tasks in isolated `git worktree`s (`feature/*`, `fix/*`, `docs/*`) with explicit non-overlapping file-ownership slices.
3. **Single-Integrator Rebuild:** Workers edit source files (`src/`, `docs/`, `tests/`) only; one integrator merges slices and executes `npm run build && npm run check`.
4. **Shared Memory & Vault:** Persist durable facts in `.agents/memory/` (indexed solely by `.agents/rules/00-project-memory.md`) and deep architecture/gotchas in `.agents/knowledge-base/`, keeping all content public-repo clean.

## Consequences

- **Positive:** Multiple agents work in parallel without bot downtime, bundle conflicts, context loss, or end-user leakage; both Antigravity and Claude Code share one source of truth.
- **Trade-offs:** Contributors must respect worktree discipline and keep `AGENTS.md`/`.agents/` free of local paths or secrets so `agy plugin validate --strict .` stays at `0` warnings.
- **Related:** [[ADR-003-zero-dep-esbuild-committed-bundles]], [[poller-lease-and-409-conflict]]
