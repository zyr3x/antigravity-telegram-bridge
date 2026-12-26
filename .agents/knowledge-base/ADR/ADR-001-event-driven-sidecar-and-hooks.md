---
id: ADR-001
title: Event-Driven Sidecar and Lifecycle Hooks (Zero Idle Tokens)
status: Accepted
date: 2026-12-26
tags:
  - adr
  - architecture
  - sidecar
  - hooks
---

# ADR-001: Event-Driven Sidecar and Lifecycle Hooks

## Context

Naive Telegram integrations poll `getUpdates` from an LLM loop or CRON prompt and require the agent to invoke a `send_message` tool at the end of every turn. That burns tokens continuously while idle, increases latency, and leaks tool-call boilerplate into every conversation.

## Decision

Split Telegram transport and reply delivery into two zero-token Node.js runtimes coordinated via atomic JSON state under `PLUGIN_DATA`:

1. **Persistent Sidecar Daemon** (`sidecars/telegram-listener/sidecar.json` → `src/sidecar-daemon.mjs` → `src/core/router.mjs`):
   - Maintains native Telegram `getUpdates` long-polling (`25s` normal / `5s` during active pairing) at **0 LLM tokens**.
   - Handles all slash commands (`/menu`, `/chats`, `/model`, `/voice`, `/bind`, `/mute`, `/unmute`, `/ping`, `/help`), paginated inline menus, smart-card callbacks, and 1-tap pairing locally.
   - Dispatches only authenticated user prompts into Antigravity conversations via `src/core/agentapi.mjs`.
2. **Lifecycle Hooks** (`hooks.json` → `src/hook-runner.mjs`):
   - `SessionStart`: registers session metadata; injects a 1-line system hint **only** when the conversation is bound to a Telegram route (`0` tokens for unbound desktop chats).
   - `PreToolUse`: updates a single live progress message in place (throttled by `events.progressThrottleMs`).
   - `PostToolUse`: exits in `<5ms` on success; alerts only on tool failure.
   - `Stop`: reads the latest assistant turn directly from `transcript.jsonl` (resolving `truncated_fields` via `transcript_full.jsonl` in `src/core/transcript.mjs`) and delivers formatted HTML, paginated smart cards, or TTS Opus voice bubbles with **0 extra LLM tool calls**.
3. **Fail-Open Hook Contract:** `src/hook-runner.mjs` catches all errors and exits `0` with `{}` so a Telegram outage can never block or crash an Antigravity agent loop.

## Consequences

- **Positive:** `0` idle tokens, `0` extra tool calls per reply, zero external webhook server or domain required.
- **Trade-offs:** Requires careful single-poller coordination between Sidecar and MCP pairing fallback (see [[poller-lease-and-409-conflict]]) and strict `agentapi` invocation handling (see [[agentapi-subcommand-and-fallback]]).
- **Related:** [[ADR-003-zero-dep-esbuild-committed-bundles]], [[poller-lease-and-409-conflict]], [[agentapi-subcommand-and-fallback]]
