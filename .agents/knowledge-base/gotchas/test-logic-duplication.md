---
title: Real Module Assertions vs. Test Logic Duplication
updated: 2026-12-26
tags:
  - gotcha
  - testing
  - quality
---

# Gotcha: Never Duplicate Production Logic Inside Tests

**Source:** `tests/core.test.mjs` (`npm test` runs `node --test tests/*.test.mjs`)

## Anti-Pattern to Avoid

Re-implementing a helper function (e.g., URL encoding, regex parsing, path filtering, or pagination math) inline inside a test file and asserting against the copy creates **green-but-useless filler tests** that keep passing even when `src/` regresses.

## Required Standard

1. **Import and call the real exported symbols** from `src/core/*.mjs` or `src/*.mjs` (or spawn the real built scripts in `scripts/*.mjs` with an isolated temp `TG_BRIDGE_DATA_DIR`, as `tests/core.test.mjs#L189-L310` and `#L432-L455` do for hooks, MCP stdio, and sidecar).
2. **Stub only external I/O boundaries** (`globalThis.fetch` for `api.telegram.org`, fake CLI shims for `ANTIGRAVITY_AGENTAPI_EXE` or `agy`) — never re-implement internal routing, formatting, or store logic in test mocks.
3. **Splitting tests for parallel work:** `package.json` runs `node --test tests/*.test.mjs`, so parallel workers can add focused `tests/<module>.test.mjs` suites without colliding on `tests/core.test.mjs`.
4. **Always clean up temp dirs and restore `globalThis.fetch` / `process.env`** inside `try { ... } finally { ... }` blocks so tests remain order-independent.

- **Related:** [[ADR-004-multi-agent-dev-architecture]], [[agentapi-subcommand-and-fallback]], [[is-blocked-media-path-security]]
