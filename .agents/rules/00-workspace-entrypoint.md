---
description: Single workspace entry point for all AI agents developing Bridge for Telegram (replaces root AGENTS.md to keep agy plugin validate --strict at 0 warnings).
trigger: always_on
---

# Workspace Entry Point — Bridge for Telegram (`antigravity-telegram-bridge`)

Single entry point for all AI agents (Antigravity chats, subagents, `/swarm` workers, and Claude Code via `.claude/rules -> ../.agents/rules` + `CLAUDE.md -> .agents/AGENTS.md`) working in this repository.

> **Why this file lives in `.agents/rules/` instead of root `AGENTS.md`:** `agy plugin validate --strict .` warns on root `AGENTS.md` in any `plugin.json` repo (`never loaded: plugins load rules only from rules/`). Keeping the workspace entry point in `.agents/rules/00-workspace-entrypoint.md` guarantees **always-on loading in this workspace**, **0 warnings in strict Marketplace validation**, and **0 leakage into end-user plugin installs** (see `.agents/knowledge-base/gotchas/plugin-root-agents-md-validator-warning.md`).

---

## Critical Rules (Read First — Zero Exceptions)

1. **Plugin Surface vs. Workspace Isolation:**
   - Plugin-root assets (`plugin.json`, `mcp_config.json`, `hooks.json`, `sidecars/`, `skills/telegram-bridge/`, `scripts/`) ship to **every end user** who installs the plugin.
   - Keep **100% of developer/multi-agent instructions** strictly inside `PROJECT_MAP.md`, `.agents/`, and `.claude/` (`CLAUDE.md -> .agents/AGENTS.md`).
   - **Never** create a `rules/` folder at the repository root, **never** create a root `AGENTS.md` (breaks `agy plugin validate --strict .`), and **never** put internal dev skills inside root `skills/`.
2. **Docs-First & Anti-Hallucination:**
   - Always follow: `Decompose request` → `Read PROJECT_MAP.md + relevant .agents/knowledge-base/ ADRs & gotchas` → `Plan / Implement`.
   - **Never guess file paths, symbols, or schemas** — verify with search/read tools first (`src/core/store.mjs` is the source of truth for `config.json` and `state.json`).
   - **Never edit blind** — read the exact lines before editing.
   - **Never diagnose runtime bugs without logs** — inspect `PLUGIN_DATA/{state.json,events.jsonl}` or a minimal test repro first (see `.agents/skills/plugin-dev-cycle/SKILL.md`).
   - **Never brute-force** — if stuck or iterating blindly, STOP and re-read `PROJECT_MAP.md`, `.agents/knowledge-base/gotchas/`, and the actual module source.
3. **Live Sidecar & Clean `main` Rule:**
   - The primary checkout is symlinked from `~/.gemini/config/plugins/telegram-bridge`, and `src/sidecar-daemon.mjs` auto-restarts whenever `scripts/sidecar-daemon.mjs` changes `mtime`.
   - Keep the primary checkout on clean `main`. Develop all non-trivial features, fixes, and parallel multi-agent tasks in isolated `git worktree`s (`feature/*`, `fix/*`, `docs/*`). See `.agents/rules/worktree-and-live-plugin.md`.
4. **Never Hand-Edit Minified Bundles:**
   - Never manually edit `scripts/mcp-server.mjs`, `scripts/sidecar-daemon.mjs`, `scripts/hook-runner.mjs`, or `src/ui/generated-html.mjs`.
   - Always regenerate via `npm run build` (`scripts/build.mjs`) and commit rebuilt bundles alongside source changes (enforced by `.github/workflows/validate.yml`).
   - Never resolve merge conflicts inside minified bundles by hand — resolve source files and re-run `npm run build`.
5. **Public Repository Hygiene & Security:**
   - This repository is **public** and published to the Antigravity Marketplace.
   - **Zero** bot tokens, API keys, personal absolute filesystem paths, or private-project references anywhere in tracked files. Use repo-relative paths only.
   - Never weaken `isBlockedMediaPath()` in `src/mcp-server.mjs` or `redactToken()` in `src/core/telegram-api.mjs`.
6. **Commit & Release Discipline:**
   - **Never** add AI attribution or co-author trailers to commits, PR bodies, or annotated tags.
   - Synchronize version in all 3 files (`package.json`, `plugin.json`, and `src/mcp-server.mjs` — both `buildSnapshot().version` and `McpServer` constructor) before tagging `vX.Y.Z`.
   - Every change must pass `npm run check` (`npm run build && npm test && agy plugin validate --strict .`) with **0 errors / 0 warnings**.

---

## Navigation Map

- **Architecture & File Index:** `PROJECT_MAP.md` (read this first on any new task)
- **Workspace Harness Guide:** `.agents/AGENTS.md` (also linked as `CLAUDE.md`)
- **Always-Loaded Rules:**
  - `.agents/rules/00-workspace-entrypoint.md` — this entry point
  - `.agents/rules/00-project-memory.md` — single index for shared `.agents/memory/` + write protocol
  - `.agents/rules/01-core-lessons.md` — high-signal engineering lessons
  - `.agents/rules/worktree-and-live-plugin.md` — live Sidecar safety, worktrees, bundle rebasing
  - `.agents/rules/release-and-marketplace.md` — 3-file version sync, strict validation, automated GitHub Releases
- **Knowledge Base (ADRs & Gotchas):** `.agents/knowledge-base/000-index/Home.md` (rules in `.agents/knowledge-base/AGENTS.md`)
- **Feature Specs & Checklists:** `.agents/features/FR-000-INDEX.md` and `.agents/features/FR-TEMPLATE.md`
- **Workflows:** `.agents/workflows/feature-kickoff.md`, `.agents/workflows/release.md`
- **Internal Dev Skills:** `.agents/skills/plugin-dev-cycle/SKILL.md`

---

## Sub-Agent Delegation & Parallel Ownership

When a task splits into **2+ independent slices**, run dedicated subagents or `/swarm` workers concurrently (sweet spot: **2–5 agents**) rather than working sequentially.

- **Self-contained briefs:** Every worker receives exact repo-relative file paths, an explicit non-overlapping write scope, acceptance criteria, and required test assertions.
- **Clean File-Ownership Slices:**
  - **Routing & Commands:** `src/core/router.mjs`, `src/core/router/*.mjs`, `src/core/agentapi.mjs`, `src/core/store.mjs`, `src/core/paths.mjs`, `src/core/security.mjs`
  - **Hooks & Sidecar Runtime:** `src/hook-runner.mjs`, `src/sidecar-daemon.mjs`, `src/core/transcript.mjs`, `src/core/tts.mjs`, `src/core/telegram-api.mjs`
  - **MCP Server & Smart UI:** `src/mcp-server.mjs`, `src/mcp/*.mjs`, `src/core/smart-ui.mjs`, `src/core/formatter.mjs`
  - **Programmatic SDK:** `src/sdk/index.mjs`, `src/sdk/index.d.ts`, `tests/sdk.test.mjs`
  - **Dashboard UI & Static Site/Mini App:** `src/ui/*` (excluding `src/ui/generated-html.mjs`), `docs/{index,view,privacy}.html`
  - **Tests:** `tests/core.test.mjs` or isolated module suites `tests/<module>.test.mjs` (`package.json` runs `node --test tests/*.test.mjs`)
- **Single-Integrator Build Rule:** Parallel workers edit **only source files** and do not commit competing diffs in `scripts/*.mjs` or `src/ui/generated-html.mjs`. One coordinator/integrator merges all slices and runs `npm run build && npm run check`.

---

## Shared Memory & Knowledge Discipline

- Record every reusable project fact/invariant in `.agents/memory/<kebab-slug>.md` and register it in `.agents/rules/00-project-memory.md`.
- Record architectural decisions in `.agents/knowledge-base/ADR/` and sharp runtime edges in `.agents/knowledge-base/gotchas/`, linking them from `.agents/knowledge-base/000-index/Home.md`.
- Never store shared project memory in private per-tool directories.

---

## Output Format

- Keep responses concise, structured, and free of filler or apologies.
- Use H2 template headers (`## 🏁 DONE`, `## 📝 CHANGE`, `## 🔎 ANALYSIS`, `## 📋 PLAN`, `## 🐛 BUG`, `## 📍 ANSWER`), dash lists, bold labels, clickable file links with line ranges, and a `**Docs:**` reference section when relevant.
