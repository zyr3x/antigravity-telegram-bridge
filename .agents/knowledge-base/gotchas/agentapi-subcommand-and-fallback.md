---
title: agentapi Subcommand Prefix, --as-user Fallback, and Stale Project Recovery
updated: 2026-12-26
tags:
  - gotcha
  - agentapi
  - sidecar
---

# Gotcha: `agentapi` Subcommand, `--as-user` Fallback & Stale `ANTIGRAVITY_PROJECT_ID`

**Source:** `src/core/agentapi.mjs#L83-L289`

## 1. `ANTIGRAVITY_AGENTAPI_EXE` Points to `language_server`

In live Antigravity Sidecar environments, `process.env.ANTIGRAVITY_AGENTAPI_EXE` points to the `language_server` binary rather than a standalone `agentapi` wrapper script. Calling it directly with `send-message` or `new-conversation` fails with `Starting language server process`.

- **Invariant:** `resolveAgentApiInvocation()` (`src/core/agentapi.mjs#L83-L106`) checks `path.basename(exe)` against `/^agentapi(\.exe|\.bat|\.cmd|\.sh)?$/` and prepends `["agentapi"]` as `prefixArgs` whenever the binary is not already an `agentapi` shim.
- **JSON Error Envelope:** `runAgentApi()` (`src/core/agentapi.mjs#L120-L152`) also inspects JSON `stdout` for `{ "error": "..." }` even when the process exits `0`, and strips noisy `ERROR: logging before google.Init:` prefixes via `cleanAgentApiError()`.

## 2. Cross-Project `--as-user` Fallback

When sending into a desktop conversation belonging to a different project (or from a non-sidecar caller), `send-message --as-user` can be rejected by the host even though standard `send-message` succeeds.

- **Invariant:** `sendToAntigravityConversation()` (`src/core/agentapi.mjs#L256-L289`) automatically retries `["send-message", "--", conversationId, content]` without `--as-user` whenever the error is **not** a `not_found` / `deleted` conversation error.

## 3. Stale Startup `ANTIGRAVITY_PROJECT_ID`

If a user deletes the workspace/project that existed when the Sidecar booted, `ANTIGRAVITY_PROJECT_ID` in the Sidecar's environment becomes stale and `new-conversation` returns `project ... not found`.

- **Invariant:** `createAntigravityConversation()` (`src/core/agentapi.mjs#L197-L254`) detects `/project .*not[_ ]found/i` and retries with `{ stripProjectEnv: true }` (removing `ANTIGRAVITY_PROJECT_ID` from the child env), and applies the same recovery on the `ConversationService` HTTP fallback (`HTTP 404`).

## Verification

Covered by real invocation/shim tests in `tests/core.test.mjs#L534-L593` and `#L715-L827`.

- **Related:** [[ADR-001-event-driven-sidecar-and-hooks]], [[test-logic-duplication]]
