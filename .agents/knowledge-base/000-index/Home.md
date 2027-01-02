---
title: Bridge for Telegram Knowledge Base
updated: 2026-12-26
tags:
  - index
  - architecture
---

# Knowledge Base Hub — Bridge for Telegram

Central graph index for architectural decisions, verified gotchas, and shipped feature notes. See `.agents/knowledge-base/AGENTS.md` for vault conventions and `PROJECT_MAP.md` for the live file map.

## Architectural Decision Records (`ADR/`)

- [[ADR-001-event-driven-sidecar-and-hooks]] — Zero-idle-token event engine (long-polling Sidecar + Lifecycle Hooks)
- [[ADR-002-zero-server-mini-app-hash-views]] — Zero-server Telegram Mini App views via `#p=` DEFLATE fragments (`docs/view.html`)
- [[ADR-003-zero-dep-esbuild-committed-bundles]] — Committed zero-dependency esbuild runtime scripts & inlined MCP App HTML
- [[ADR-004-multi-agent-dev-architecture]] — Workspace `.agents/` isolation vs. end-user plugin surface + worktree parallelism
- [[ADR-005-modular-submodules-and-public-sdk]] — Decomposing router, MCP server, and Dashboard UI into submodules + zero-dep typed SDK

## Verified Gotchas (`gotchas/`)

- [[agentapi-subcommand-and-fallback]] — `ANTIGRAVITY_AGENTAPI_EXE` `agentapi` subcommand, `--as-user` cross-project fallback, stale `ANTIGRAVITY_PROJECT_ID` retry
- [[poller-lease-and-409-conflict]] — Single-poller lock priority, Telegram `409 Conflict` backoff, offset advance before processing
- [[is-blocked-media-path-security]] — Exfiltration guard on `telegram_send(mediaPath)` blocking credentials & `config.json`
- [[mini-app-url-length-budget]] — `MAX_WEBAPP_URL_LEN` (`7500`) limit, private DM `web_app` vs. group `url`, and standalone `.html` fallback
- [[test-logic-duplication]] — Importing and asserting real module behavior in `tests/*.test.mjs` without logic duplication
- [[plugin-root-agents-md-validator-warning]] — Why workspace entry point lives in `.agents/rules/00-workspace-entrypoint.md` instead of root `AGENTS.md`

## Shipped Feature Notes (`feature-notes/`)

- [[README|Feature Notes Index & Template]] — Concise "what shipped" records for completed `FR-XXX` blueprints
- [[FR-001-modular-architecture-and-sdk]] — Modular submodule refactor (`router/`, `mcp/`, `ui/`) + zero-dependency typed SDK (`src/sdk/`)
- [[FR-002-agent-embed-generative-ui]] — Zero-token `<agent-embed>` Generative UI cards (inline Retina PNG + sandboxed Mini App + `telegram_ui(kind="html")`)
- [[FR-003-forum-topic-hub]] — Forum Topic Hub (`#General` auto-spawns topics named after bound chats, 1:1 locked sub-topics, `/sync_topics`)
- [[FR-004-project-picker-and-scoped-chats]] — Antigravity `/projects` picker, project-filtered `/chats`, and `projectId`-scoped new chats & Forum Topics
