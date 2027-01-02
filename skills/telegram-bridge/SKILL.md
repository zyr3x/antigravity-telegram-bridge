---
name: telegram-bridge
description: >-
  Event-driven Telegram hub for Antigravity: setup/pair a bot via interactive
  dashboard, send interactive Telegram Mini App UI views (tables, charts, git
  diffs, cards, forms), route multi-chat & Forum Topics, send alerts/files,
  request human-in-the-loop button decisions, and use captured Telegram inbox
  items. Activate when the user mentions Telegram setup, interactive UI replies,
  notifications, alerts, routing, or interactive approvals.
---

# Bridge for Telegram (v2.7 — Forum Topic Hub, /projects, Generative UI Cards & Zero Idle Tokens)

Bridge for Telegram connects Antigravity to Telegram using a background **Sidecar**
long-polling daemon, zero-token **Lifecycle Hooks**, zero-server **Telegram Mini
App / WebView** interactive replies, and an **MCP App Dashboard** (accessible
from the **Plugins** sidebar or side panel).

## Core Principles (Token Discipline)

1. **Never create a polling CRON.** The bundled Sidecar daemon handles incoming
   Telegram updates, local slash commands (`/menu`, `/projects`, `/chats`,
   `/sync_topics`, `/voice`, `/join`, `/leave`, `/new`, `/model`, `/status`,
   `/bind`, `/mute`, `/unmute`), in-place paginated menu navigation, and 1-tap
   pairing at **0 LLM tokens**.
2. **Never call `telegram_send` just to repeat your final answer** in a bound
   conversation — the `Stop` lifecycle hook automatically formats and delivers
   your final response to Telegram with **0 extra tool calls**, including
   single-message pagination (`◀ Prev · Next ▶` + `📥 Full .md`), smart
   inline buttons (`✅ Proceed` / `✏️ Revise` on Plans, clickable `Option A–D`
   chips on questions, and `📊 Git Diff` on code changes), and automatic inline
   Retina PNG + Mini App rendering of `<agent-embed src="file:///...html">`
   Generative UI cards.
3. Use MCP tools only for explicit actions:
   - `open_dashboard` — open the interactive Setup Wizard, Capture Inbox,
     Multi-Chat / Forum Topic Router, Event Hook Controls, and Live Feed.
   - `telegram_ui` — deliver a rich interactive UI view (`table`, `chart`,
     `diff`, `cards`, `form`, or `html`) directly inside Telegram via inline
     Retina PNG card and/or zero-server Mini App / WebView (compressed inside
     URL `#hash`, with automatic offline `.html` fallback for large payloads).
   - `telegram_send` — send proactive alerts, synthesized playable Telegram voice
     messages (`ttsText` + optional `ttsVoice` / `ttsStyle` via Gemini 3.8 Flash
     TTS or zero-key local neural Opus TTS), or attach voice/audio/video/photo/file
     (`mediaPath` + `mediaType`: `"voice" | "audio" | "video" | "photo" | "document"`).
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
- **Interactive UI views in Telegram (tables, charts, diffs, forms)**:
  Call `telegram_ui` with `kind`:
  - `"table"` — `columns: ["Service", "Latency"]` + `rows: [...]` (sortable, filterable, Copy CSV)
  - `"chart"` — `items: [{ label, value, displayValue }]` (KPI strip + bar chart)
  - `"diff"` — `gitDiffCwd: "/path/to/repo"` (or `files`) for syntax-colored collapsible git diffs
  - `"cards"` — `items: [{ title, body, badge, group }]` with group filter chips
  - `"form"` — `fields: [{ name, label, type, options, default }]` for 1-tap multi-field user input back into the conversation
  - `"html"` — `htmlPath: "/path/to/card.html"` (or `data: { html }`) for custom Antigravity Generative UI Tailwind cards & interactive widgets (rendered as inline Retina PNG + sandboxed Mini App)
- **Multi-chat / Forum Topics (Forum Topic Hub — 1 Topic = 1 Chat)**:
  In Telegram Forum Supergroups, `#General` acts as the zero-token Topic Hub:
  `/chats`, `/new`, or sending a prompt in `#General` automatically creates a
  dedicated Forum Topic named after the bound Antigravity conversation (or
  jumps straight to an already-open topic), while sub-topics stay locked 1:1
  so chats cannot be overwritten inside a sub-topic. Use `/sync_topics` to
  rename existing topics to match their bound chat titles. Call `telegram_routes`
  (`list` / `bind` / `create_topic`) or `open_dashboard` (tab `"routes"`) to
  manage routes (`interactive`, `capture_only`, `notifications_only`).
- **Human-in-the-loop approvals**:
  Call `telegram_ask` with concise `question` and 2–6 short `options`.
- **Voice & audio messages (incoming & outgoing TTS)**:
  - Incoming Telegram voice/audio messages are saved as `.ogg` / `.mp3` so you
    can listen to them directly with `read_file` (`AudioOptions`) at 0 setup.
  - To reply with a synthesized playable Telegram voice waveform bubble, call
    `telegram_send` with `ttsText` (clean verbatim spoken text, no Markdown) and
    optional `ttsVoice` (`"Kore"`, `"Charon"`, `"Puck"`, `"Algenib"`, `"Milena"`,
    `"Samantha"`, or custom `"voice_..."`) or attach a generated audio/video file
    with `mediaPath` + `mediaType` (`"voice"` auto-transcodes WAV/MP3/AIFF/M4A
    to 48 kHz Ogg Opus via `ffmpeg`, or use `"audio"` / `"video"` / `"document"`).
- **Proactive alerts & files**:
  Call `telegram_send` with `level` (`info`, `success`, `warning`, `critical`)
  and optional `mediaPath` + `mediaType` (`photo` or `document`). Markdown is
  converted to Telegram-safe HTML and chunked automatically.
