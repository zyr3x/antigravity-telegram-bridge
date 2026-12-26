---
name: telegram-bridge
description: >-
  Event-driven Telegram hub for Antigravity: setup/pair a bot via interactive
  dashboard, route multi-chat & Forum Topics, send alerts/files, request
  human-in-the-loop button decisions, and use captured Telegram inbox items.
  Activate when the user mentions Telegram setup, notifications, alerts,
  routing, or interactive approvals.
---

# Bridge for Telegram (v2.0 — Event-Driven, Zero Idle Tokens)

Bridge for Telegram connects Antigravity to Telegram using a background **Sidecar**
long-polling daemon, zero-token **Lifecycle Hooks**, and an interactive **MCP
App Dashboard** (accessible from the **Plugins** sidebar or side panel).

## Core Principles (Token Discipline)

1. **Never create a polling CRON.** The bundled Sidecar daemon handles incoming
   Telegram updates, local slash commands (`/chats`, `/join`, `/leave`, `/new`,
   `/model`, `/status`, `/bind`, `/mute`, `/unmute`), and 1-tap pairing at **0
   LLM tokens**.
2. **Never call `telegram_send` just to repeat your final answer** in a bound
   conversation — the `Stop` lifecycle hook automatically formats and delivers
   your final response to Telegram with **0 extra tool calls**.
3. Use MCP tools only for explicit actions:
   - `open_dashboard` — open the interactive Setup Wizard, Capture Inbox,
     Multi-Chat / Forum Topic Router, Event Hook Controls, and Live Feed.
   - `telegram_send` — send proactive alerts, mid-task progress updates,
     photos/documents (`mediaPath`), or target a specific alert channel/topic.
   - `telegram_ask` — send a human-in-the-loop question with 2–6 inline buttons
     (optionally blocking up to `waitSeconds` or forwarding asynchronously).
   - `telegram_routes` — list routes, bind the current conversation to a route,
     or create a new Telegram Forum Topic (`create_topic`).

## Common User Requests

- **Setup / pair / configure Telegram ("setup telegram", "настрой телеграм")**:
  Call `open_dashboard` (tab `"overview"`). The user pastes their `@BotFather`
  token and clicks the 1-tap Telegram pairing link — no `@userinfobot` or
  manual `.env` editing required. Existing v1 `.env` files can be imported in
  one click inside the dashboard.
- **Multi-chat / Forum Topics**:
  Call `telegram_routes` (`list` / `bind` / `create_topic`) or `open_dashboard`
  (tab `"routes"`). Routes support three modes: `interactive` (2-way),
  `capture_only` (0-token mobile intake to Side Panel Inbox), and
  `notifications_only` (1-way team/CI alert channel).
- **Human-in-the-loop approvals**:
  Call `telegram_ask` with concise `question` and 2–6 short `options`.
- **Proactive alerts & files**:
  Call `telegram_send` with `level` (`info`, `success`, `warning`, `critical`)
  and optional `mediaPath` + `mediaType` (`photo` or `document`). Markdown is
  converted to Telegram-safe HTML and chunked automatically.
