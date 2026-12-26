---
id: ADR-005
title: Modular Submodule Decomposition and Extensible Zero-Dependency SDK
status: Accepted
date: 2026-12-26
tags:
  - adr
  - modularity
  - sdk
  - developer-experience
---

# ADR-005: Modular Submodule Decomposition & Extensible Zero-Dependency SDK

## Context

By `v2.4.0`, three core files had grown past 1,500 lines (`src/mcp-server.mjs` `1781L`, `src/core/router.mjs` `1629L`, and `src/ui/dashboard.mjs` `1528L`), increasing merge-conflict risk for parallel multi-agent development and making downstream extension harder for forks and community contributors. In addition, developers wanting to reuse the plugin's zero-server Mini App encoder, Opus TTS pipeline, or local Telegram router programmatically had no unified SDK surface or TypeScript declarations.

## Decision

1. **Decompose All 3 Monoliths with 100% Backwards-Compatible Facades:**
   - **Router (`src/core/router/`):** Split into `registry.mjs`, `menus.mjs`, `commands.mjs`, `callbacks.mjs`, and `dispatch.mjs`, orchestrated by a lean `src/core/router.mjs` facade with zero circular imports.
   - **MCP Server (`src/mcp/` + `src/core/security.mjs`):** Extract `isBlockedMediaPath()` into lower-layer `src/core/security.mjs` (shared cleanly by both MCP and SDK) and split server internals into `src/mcp/{snapshot,tools,ui-actions}.mjs` wired from a lean `src/mcp-server.mjs` entrypoint (retaining single-constant `SERVER_VERSION` sync).
   - **Dashboard UI (`src/ui/`):** Split into `src/ui/lib/dom.mjs` and per-tab renderers `src/ui/views/{wizard,overview,inbox,routes,events,feed}.mjs`, keeping `src/ui/dashboard.mjs` as a lean app shell bundled seamlessly by `scripts/build.mjs` (`esbuild`).
2. **Expose a Zero-Dependency Programmatic SDK (`src/sdk/index.mjs` + `src/sdk/index.d.ts`):**
   - Provide `createTelegramBridge({ dataDir, botToken, viewerUrl })` exposing `getConfig`, `getState`, `getRoutes`, `getStatus`, `send`, `speak`, `ui`, `ask`, `createTopic`, `registerCommand`, `use`, and `processUpdate`.
   - Enforce `isBlockedMediaPath()` inside SDK `bridge.send({ mediaPath })` identically to the MCP `telegram_send` tool.
   - Expose custom 0-token slash-command & update-middleware hooks via `src/core/router/registry.mjs` (executed only after bot-sender filtering and admin auth checks).
   - Publish clean ESM subpath `exports` and `types` in `package.json` (`"."`, `"./sdk"`, `"./ui"`, `"./formatter"`, `"./tts"`, `"./security"`).

## Consequences

- **Positive:** Parallel agents can now own individual views, MCP tool modules, or router layers with minimal merge friction; downstream developers and forks get a typed, zero-dependency programmatic SDK without weakening any security guardrail or `0`-idle-token discipline.
- **Trade-offs:** Slightly deeper module tree under `src/`; mitigated by `PROJECT_MAP.md` and `esbuild` continuing to emit the same 3 single-file zero-dep runtime bundles in `scripts/`.
- **Related:** [[ADR-001-event-driven-sidecar-and-hooks]], [[ADR-003-zero-dep-esbuild-committed-bundles]], [[ADR-004-multi-agent-dev-architecture]], [[is-blocked-media-path-security]]
