---
title: Single-Poller Lease, 409 Conflict Backoff, and Offset-Before-Process
updated: 2026-12-26
tags:
  - gotcha
  - sidecar
  - telegram-api
  - concurrency
---

# Gotcha: Poller Lease, Telegram `409 Conflict` & Offset Ordering

**Sources:** `src/core/store.mjs#L421-L474`, `src/sidecar-daemon.mjs#L83-L169`, `src/mcp-server.mjs#L237-L277`

## 1. Single-Poller Lock Priority (`sidecar` > `mcp-fallback`)

Telegram Bot API allows only **one** active `getUpdates` consumer per bot token; concurrent calls return `409 Conflict`. Both the Sidecar daemon and the MCP server's pairing/CLI helper (`pollUpdatesOnceIfUnowned`) can poll.

- **Invariant:** `acquirePollerLock(dataDir, owner)` (`src/core/store.mjs#L440-L463`) writes `PLUGIN_DATA/poller.lock.json` (`pid`, `owner`, `acquiredAt`, `heartbeatAt`).
- A lock is considered stale if `heartbeatAt` is older than `45_000 ms` or `isPidAlive(pid)` returns `false`.
- `owner === "sidecar"` always preempts `"mcp-fallback"`; `"mcp-fallback"` yields immediately whenever `"sidecar"` holds a live lock (`src/mcp-server.mjs#L246-L249`).

## 2. Telegram `409 Conflict` Exponential Backoff

If an external bot instance or legacy webhook is still attached to the same token, `getUpdates` fails with `errorCode === 409`.

- **Invariant:** `src/sidecar-daemon.mjs#L111-L122` logs a `poller_conflict` event into `events.jsonl` and backs off exponentially (`2s` → `4s` → … capped at `30s`) instead of tight-looping and hammering Telegram.

## 3. Advance `offset` BEFORE Processing Updates

Crashing mid-turn after processing a Telegram message would replay the exact same prompt infinitely on restart if `offset` were persisted only at the end of the loop.

- **Invariant:** Both `src/sidecar-daemon.mjs#L128-L133` and `src/mcp-server.mjs#L261-L265` persist `state.offset = Math.max(s.offset || 0, maxUpdateId + 1)` **before** calling `processTelegramUpdate()`.
- For media albums (`media_group_id`), `sidecar-daemon.mjs#L137-L169` waits `350 ms`, pulls trailing sibling items with `timeout: 0`, advances `offset` again immediately, and coalesces siblings into `_albumMessages` before dispatching once.

- **Related:** [[ADR-001-event-driven-sidecar-and-hooks]], [[ADR-004-multi-agent-dev-architecture]]
