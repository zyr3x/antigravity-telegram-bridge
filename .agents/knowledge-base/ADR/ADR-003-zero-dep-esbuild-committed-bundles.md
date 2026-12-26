---
id: ADR-003
title: Zero-Dependency Committed esbuild Bundles for Instant Plugin Execution
status: Accepted
date: 2026-12-26
tags:
  - adr
  - build
  - marketplace
---

# ADR-003: Zero-Dependency Committed esbuild Bundles

## Context

Antigravity Marketplace plugins installed via `agy plugin install <repo>` execute directly on Antigravity's bundled Node.js runtime (`>=20`) without running `npm install` on end-user machines. At the same time, the MCP server depends on `@modelcontextprotocol/sdk`, `@modelcontextprotocol/ext-apps`, and `zod`, and serves two self-contained single-file HTML MCP App UIs (`dashboard` and `status-card`) plus `docs/view.html` for standalone fallbacks.

## Decision

Use `scripts/build.mjs` (`esbuild`) to produce and **commit** zero-runtime-dependency bundles:

1. **Inlined UI Module (`src/ui/generated-html.mjs`):** Bundles `src/ui/dashboard.mjs` and `src/ui/status-card.mjs` as browser IIFEs, inlines CSS and base64 `src/ui/logo-64.png`, escapes `</script>`, and embeds `docs/view.html`.
2. **Self-Contained Node ESM Entrypoints (`scripts/*.mjs`):** Bundles `src/mcp-server.mjs`, `src/sidecar-daemon.mjs`, and `src/hook-runner.mjs` with `packages: "bundle"` (only `node:*` built-ins stay external) and marks them executable (`0755`).
3. **CI Parity Enforcement:** `.github/workflows/validate.yml` runs `npm run build` followed by `git diff --exit-code scripts/ src/ui/generated-html.mjs` on every push and PR so committed bundles can never drift from `src/`.

## Consequences

- **Positive:** Instant zero-install plugin activation across macOS, Windows, and Linux; passes `agy plugin validate --strict .` cleanly.
- **Trade-offs:** Minified generated files cause messy merge conflicts if multiple branches rebuild concurrently. Mitigated by the **Single-Integrator Build Rule** (see [[ADR-004-multi-agent-dev-architecture]] and `.agents/rules/worktree-and-live-plugin.md`).
- **Related:** [[ADR-004-multi-agent-dev-architecture]], [[ADR-001-event-driven-sidecar-and-hooks]]
