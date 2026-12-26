---
id: FR-001
title: "Modular Submodule Decomposition and Extensible Zero-Dependency SDK"
status: done
created: 2026-12-26
updated: 2026-12-26
tags:
  - architecture
  - modularity
  - sdk
  - developer-experience
---

# FR-001: Modular Submodule Decomposition & Extensible Zero-Dependency SDK

## 1. Problem & Goal

- **User Problem:** While core utilities (`src/core/{paths,store,telegram-api,agentapi,formatter,smart-ui,transcript,tts}.mjs`) are already cleanly separated, three central files grew into large monoliths (`src/mcp-server.mjs` `1781L`, `src/core/router.mjs` `1629L`, `src/ui/dashboard.mjs` `1528L`), and there is no ergonomic programmatic SDK entrypoint or extension hook layer for future agents, forks, and downstream contributors.
- **Goal:** Decompose the three monoliths into cohesive, single-responsibility submodules with 100% backwards-compatible facade exports, expose a clean zero-dependency ESM + TypeScript-typed SDK (`src/sdk/index.mjs` + `src/sdk/index.d.ts` + `package.json` `exports`) with a programmatic command/middleware extension registry, and add dedicated real-behavior SDK tests (`tests/sdk.test.mjs`) with zero regressions.
- **Non-Goals:** Changing Telegram user-facing command semantics, introducing runtime npm dependencies, modifying `plugin.json` manifest permissions, or weakening any security guardrail (`isBlockedMediaPath`, `redactToken`, `0600` modes, pairing lockout).

## 2. Docs & Codebase Fact-Finding

- **Relevant ADRs / Gotchas Checked:** `[[ADR-001-event-driven-sidecar-and-hooks]]`, `[[ADR-002-zero-server-mini-app-hash-views]]`, `[[ADR-003-zero-dep-esbuild-committed-bundles]]`, `[[ADR-004-multi-agent-dev-architecture]]`, `[[is-blocked-media-path-security]]`, `[[poller-lease-and-409-conflict]]`, `[[mini-app-url-length-budget]]`, `[[test-logic-duplication]]`
- **Affected Files (verified):**
  - `src/core/router.mjs` → facade + `src/core/router/{registry,menus,commands,callbacks,dispatch}.mjs`
  - `src/mcp-server.mjs` → entrypoint + `src/mcp/{security,snapshot,tools,ui-actions}.mjs`
  - `src/ui/dashboard.mjs` → app shell + `src/ui/{lib/dom,views/{wizard,overview,inbox,routes,events,feed}}.mjs`
  - `src/sdk/index.mjs`, `src/sdk/index.d.ts`, `package.json` (`exports`, `types`)
  - `tests/sdk.test.mjs` (plus full regression pass on `tests/core.test.mjs`)
  - Rebuilt bundles: `src/ui/generated-html.mjs`, `scripts/{mcp-server,sidecar-daemon,hook-runner}.mjs`

## 3. Proposed Design & Parallel Slices

Four strictly non-overlapping parallel worker slices inside isolated worktree `feature/modular-sdk`:

- **Slice 1 (`Router Architect`):** Split `src/core/router.mjs` into `src/core/router/{registry,menus,commands,callbacks,dispatch}.mjs` + backwards-compatible `src/core/router.mjs` facade with custom command & middleware extension registry (`registerRouterCommand`, `registerUpdateMiddleware`, `clearRouterExtensions`).
- **Slice 2 (`MCP Server Architect`):** Split `src/mcp-server.mjs` into `src/mcp/{security,snapshot,tools,ui-actions}.mjs` + lean `src/mcp-server.mjs` entrypoint (preserving `isBlockedMediaPath` export, `buildSnapshot().version` + `McpServer` version sync, and all 6 registered MCP tools & 2 `ui://` resources).
- **Slice 3 (`Dashboard UI Architect`):** Split `src/ui/dashboard.mjs` into `src/ui/lib/dom.mjs` and `src/ui/views/{wizard,overview,inbox,routes,events,feed}.mjs` + lean `src/ui/dashboard.mjs` shell (preserving identical DOM structure, live polling, theme sync, and `esbuild` browser IIFE bundle compatibility).
- **Slice 4 (`Public SDK & Tests Engineer`):** Create `src/sdk/index.mjs`, `src/sdk/index.d.ts`, update `package.json` (`exports`, `types`), and write real-behavior `tests/sdk.test.mjs` testing `createTelegramBridge()`, security path blocking, Mini App URL & standalone `.html` fallback, Opus TTS helper, and custom command/middleware extension hooks.
- **Single-Integrator Step:** Reconcile imports/cross-module wiring, run `npm run build && npm run check`, update `PROJECT_MAP.md`, `README.md`, `ADR-005`, and KB feature note, merge to `main`, and verify live Sidecar reload.

## 4. End-User Acceptance Checklist (Mandatory)

- [x] **Journey 1 — Existing Plugin Behavior Unchanged:** All 15 existing integration/unit tests in `tests/core.test.mjs` pass unchanged (pairing, local commands, paginated `/chats`/`/model`/`/voice`, hooks, MCP stdio 5+1 tools & 2 `ui://` resources, Sidecar boot, rich media, smart-ui) — **Code Path Verified:** `src/core/router.mjs#L1-L148`, `src/mcp-server.mjs#L1-L133`, `src/ui/dashboard.mjs#L1-L284`, `tests/core.test.mjs#L1-L1108`
- [x] **Journey 2 — Ergonomic Zero-Dep Programmatic SDK:** Contributors can import `createTelegramBridge`, `registerCommand`, `use`, `send`, `ui`, `ask`, `speak`, `createTopic`, and 32 core utilities from `src/sdk/index.mjs` (or `package.json` subpath `exports`) with full `.d.ts` TypeScript types — **Code Path Verified:** `src/sdk/index.mjs#L90-L793`, `src/sdk/index.d.ts#L1-L523`, `package.json#L6-L20`, `tests/sdk.test.mjs#L1-L507`
- [x] **Journey 3 — Custom 0-Token Command & Middleware Extensions:** Registering a custom slash command or middleware via the SDK intercepts authorized Telegram updates at 0 LLM tokens while preserving built-in commands & bot/admin auth gating — **Code Path Verified:** `src/core/router/registry.mjs#L50-L141`, `src/core/router.mjs#L93-L120`, `src/core/router/commands.mjs#L365-L401`, `src/sdk/index.mjs#L745-L756`
- [x] **Zero-Idle-Token & Security Check:** `isBlockedMediaPath()` enforced identically in both `telegram_send` MCP tool and SDK `bridge.send({ mediaPath })`; `redactToken()`, pairing lockout, and `0600` modes preserved — **Code Path Verified:** `src/core/security.mjs#L19-L51`, `src/mcp-server.mjs#L17`, `src/mcp/tools.mjs`, `src/sdk/index.mjs#L197`
- [x] **Strict Validation Gate:** `npm run check` (`build` + `20/20` tests in `tests/*.test.mjs` + `agy plugin validate --strict .`) exits `0` with `0` warnings (`findings: []`).

## 5. Risks & Rollback

- **Live Sidecar / Breaking Risk:** Zero schema changes to `config.json` or `state.json`; isolated `git worktree` guarantees zero Sidecar disruption until full validation passes.
- **Rollback Plan:** Revert merge commit on `main` and run `npm run build`.
