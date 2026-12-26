---
id: FR-001
title: Modular Submodule Decomposition & Zero-Dependency SDK
date: 2026-12-26
tags:
  - feature-note
  - modularity
  - sdk
---

# FR-001: Modular Architecture & Extensible Zero-Dependency SDK

- **FR & Date:** `FR-001` · 2026-12-26
- **What Shipped:**
  - Split `src/core/router.mjs` (`1629L` → `148L`) into `src/core/router/{registry,menus,commands,callbacks,dispatch}.mjs` with zero circular imports and a 0-token custom command & middleware extension registry.
  - Split `src/mcp-server.mjs` (`1781L` → `133L`) into `src/core/security.mjs` + `src/mcp/{snapshot,tools,ui-actions}.mjs` with unified `SERVER_VERSION` sync and symlink-safe direct execution.
  - Split `src/ui/dashboard.mjs` (`1528L` → `284L`) into `src/ui/lib/dom.mjs` + `src/ui/views/{wizard,overview,inbox,routes,events,feed}.mjs`.
  - Added zero-dependency programmatic SDK (`src/sdk/index.mjs` + `src/sdk/index.d.ts` + `package.json` `exports`) and 5 new integration test suites (`tests/sdk.test.mjs`, bringing total suite to `20/20` green).
- **Key Files Changed:** `src/core/router/**`, `src/core/security.mjs`, `src/mcp/**`, `src/mcp-server.mjs`, `src/ui/**`, `src/sdk/index.{mjs,d.ts}`, `package.json`, `tests/sdk.test.mjs`, `PROJECT_MAP.md`, `README.md`.
- **Related:** [[ADR-005-modular-submodules-and-public-sdk]], [[is-blocked-media-path-security]], [[test-logic-duplication]]
