<p align="center">
  <img src="assets/logo.png" alt="Bridge for Telegram logo" width="108" height="108">
</p>

<h1 align="center">Bridge for Telegram</h1>

<p align="center">
  <strong>Event-driven Telegram hub for Antigravity — multi-chat &amp; Forum Topic routing, capture-to-prompt inbox, team alert channels, human-in-the-loop decision buttons, and zero idle tokens.</strong>
</p>

<p align="center">
  <a href="https://zyr3x.github.io/antigravity-telegram-bridge/">Website &amp; 30s Demo</a> ·
  <a href="https://zyr3x.github.io/antigravity-telegram-bridge/privacy.html">Privacy</a> ·
  <a href="#20-second-setup">20-Second Setup</a> ·
  <a href="#why-bridge-for-telegram">Features</a>
</p>

<p align="center">
  <img src="assets/preview.png" alt="Bridge for Telegram Dashboard — Live Overview, Capture-to-Prompt Inbox, and Multi-Chat Forum Topics" width="900">
</p>

---

## Why Bridge for Telegram?

Rather than duplicating single-user mobile remote control, **Bridge for Telegram** turns Telegram into a **local-first, zero-idle-token workflow fabric** for developers and teams:

- **Zero Idle Tokens (100% Event-Driven):** A lightweight Node.js **Sidecar** daemon uses native Telegram `getUpdates` long-polling (`0` LLM tokens while idle) and handles `/chats`, `/join`, `/leave`, `/new`, `/model`, `/status`, `/bind`, `/mute`, and `/unmute` locally. Native **Lifecycle Hooks** (`Stop`, `PreToolUse`, `PostToolUse`, `SessionStart`) auto-deliver final responses and live tool progress directly from transcripts with **zero extra agent tool calls**.
- **20-Second 1-Tap Pairing (No `@userinfobot`, No `.env`):** Open **Bridge for Telegram** in the Antigravity sidebar, paste your `@BotFather` token, and click one deep link (`t.me/<bot>?start=pair_XXXX`). Tap **Start** in Telegram — your account is paired, commands are registered, and your first route is live.
- **Forum Topic Hub &amp; Antigravity Project Picker (`/projects`, `#General` → 1 Topic = 1 Chat):**
  - **Auto-Spawn Topics Named After Bound Chats:** In Telegram Forum Supergroups, `#General` acts as your zero-token workspace hub. Pick a project with `/projects`, filter chats by project, tap an existing chat in `/chats` to jump straight into its open topic (`📌 ↗️`) or auto-create a new topic named identically to the bound Antigravity chat (`➕`), or send any prompt / `/new <task>` in `#General` to spin up a fresh topic + project-scoped conversation automatically.
  - **Strict 1:1 Sub-Topic Lock &amp; Name Sync:** Sub-topics stay locked `1:1` to their bound conversation (blocking accidental chat switches inside sub-topics with a 1-tap `↗️ Open #General` link), and `/sync_topics` renames existing topics via `editForumTopic` to match their bound Antigravity chat titles. Configurable in **Dashboard → Events** (`events.forumTopicHub`) or 1-tap from `#General` `/menu`.
  - **Per-Route Modes &amp; Model Tiers:** Each route supports its own **model tier** (`inherit`, `flash_lite`, `flash`, `pro`, or any live `agy models` ID) and **mode**:
    - `interactive` — full 2-way agent workstream + **Reply-to-Route** (reply to any older bot message to steer that exact conversation)
    - `capture_only` — zero-token mobile intake inbox
    - `notifications_only` — 1-way team/CI alert channel with Quiet Hours
- **Capture-to-Prompt Inbox (Native Side Panel):** Snap a whiteboard photo, forward a client PDF, or record a voice note into Telegram → open the **Bridge for Telegram** side panel and click **Attach to Prompt** to inject it straight into your active Antigravity conversation as a native context pill, or launch a background agent task in one click.
- **Interactive Telegram UI Replies &amp; Mini App Views (`telegram_ui` + Smart Cards):**
  - **Zero-Token Smart Reply Cards:** Long responses collapse into a single flip-page reader (`◀ Prev · 📄 1/N · Next ▶` + `📥 Full .md`), while Plans, multi-option questions, and code edits automatically gain `✅ Proceed` / `✏️ Revise`, `Option A–D`, and `📊 Git Diff` buttons with **0 extra LLM calls**.
  - **Generative UI `<agent-embed>` Cards (Inline PNG + Sandboxed Mini App):** Antigravity inline HTML cards (`<agent-embed src="file:///...html">`) are automatically detected by the `Stop` hook at **0 LLM tokens**, rendered with Antigravity semantic theme tokens into tightly-cropped 2x Retina PNG cards right inside Telegram chat, paired with an optional `✨ Open Interactive View` sandboxed Mini App button (with offline `.html` and structured text fallbacks). Configurable in **Dashboard → Events** (`photo_miniapp` / `photo` / `miniapp` / `off`, `dark` / `light`).
  - **Zero-Server Mini App Views (`telegram_ui`):** Agents can render sortable/filterable **Tables**, **Charts**, collapsible syntax-colored **Git Diffs**, **Card Boards**, 1-tap **Interactive Forms**, and custom **HTML Artifacts (`kind: "html"`)** directly inside Telegram. Payloads compress into `#p=...` URL fragments (never transmitted to any server per RFC 3986) and auto-fallback to standalone offline `.html` documents for large datasets.
- **Bidirectional Voice &amp; Speech Synthesis (`sendVoice` + TTS):** Speak to your agent via Telegram Voice Messages (auto-normalized to `.ogg` Opus for native multimodal `read_file` listening) and receive playable Telegram Voice waveform bubbles back — synthesized via **Gemini 3.8 Flash TTS** (`gemini-3.8-flash-tts`) or **Zero-Key Local OS Neural TTS + FFmpeg Opus**, plus full `voice` / `audio` / `video` / `photo` / `document` file delivery.
- **Human-in-the-Loop Decision Buttons (`telegram_ask`):** Agents can request deployment sign-offs or architecture picks via clickable Telegram inline keyboards (sync wait or async push back).
- **100% Local-First &amp; Zero Dependencies:** Runs on Antigravity's bundled Node.js runtime (`macOS`, `Windows`, `Linux`). No custom domain, no webhook server, no ngrok, no third-party relay — credentials stay on your machine (`0600`) and connect directly to `api.telegram.org`.

---

## Install

### Antigravity CLI / GitHub

```bash
agy plugin install https://github.com/zyr3x/antigravity-telegram-bridge
```

### Local Development (Symlink)

```bash
git clone https://github.com/zyr3x/antigravity-telegram-bridge.git
ln -sf "$(pwd)/antigravity-telegram-bridge" ~/.gemini/config/plugins/telegram-bridge
```

---

## 20-Second Setup

1. Open **Plugins → Bridge for Telegram** in the Antigravity left sidebar (or ask your agent: *"setup telegram"*).
2. Click **Open @BotFather**, create a bot, paste the token, and click **Verify &amp; Connect**.
3. Click **Pair in Telegram** and tap **Start** — done.

> **Upgrading from v1?** If your workspace already has a `.env` with `TG_BOT_TOKEN` and `TG_ADMIN_IDS`, the dashboard automatically offers **1-Click Import**.

### Forum Group Workspace Setup (1 Topic = 1 Chat)

1. Create a Telegram Group → enable **Topics** in Group Settings → add your bot as **Administrator** with **Manage Topics** enabled.
2. Open **`#General`** in that group:
   - Run `/projects` to choose an Antigravity project (all projects are discovered automatically).
   - Run `/chats` to jump straight into already-open topics (`📌 ↗️`) or auto-create a new Topic named identically to any unbound chat (`➕`).
   - Send any task directly in `#General` (or `/new <task>`) to auto-spawn a fresh Topic and project-scoped Antigravity conversation inside it.
3. Sub-topics stay **locked 1:1** to their bound conversation (chat switching is blocked inside sub-topics; use `/model`, `/voice`, `/mute`, or `/sync_topics` to rename existing topics to match Antigravity titles). You can toggle Forum Topic Hub mode anytime in `#General` `/menu` or **Dashboard → Events**, and configure per-route modes (`Interactive`, `Capture Only`, `Alerts Only`, `@mention`-only) in **Dashboard → Routes**.

---

## Architecture (Zero Idle Tokens)

| Component | File | Purpose | Token Cost |
| --- | --- | --- | --- |
| **MCP Server + App UI** | `mcp_config.json` → `scripts/mcp-server.mjs` | Interactive Full-Page &amp; Side Panel Dashboard (`ui://`), Mini App UI emitter (`telegram_ui`), 5 lean tools (`open_dashboard`, `telegram_send`, `telegram_ask`, `telegram_ui`, `telegram_routes`) + 1 app-only controller | Minimal (5 compact schemas) |
| **Event Sidecar** | `sidecars/telegram-listener/sidecar.json` → `scripts/sidecar-daemon.mjs` | Persistent Telegram long-polling, local slash commands, attachment downloads, Forum Topic &amp; Reply-to-Route dispatch via `agentapi` | **0 tokens** idle &amp; local cmds |
| **Lifecycle Hooks** | `hooks.json` → `scripts/hook-runner.mjs` | `SessionStart` registry, `PreToolUse` live progress message edits, `PostToolUse` error alerts, `Stop` auto-reply from `transcript.jsonl` | **0 extra LLM calls** |
| **Skill** | `skills/telegram-bridge/SKILL.md` | Lean progressive-disclosure instructions | Loaded on demand only |

---

## Telegram Commands (Handled Locally · 0 Tokens)

| Command | Action |
| --- | --- |
| `/menu` · `/status` | Interactive in-place control panel (Projects, Chats, Model, Voice Mode, Mute, Topic Lock) |
| `/projects` | Browse Antigravity projects, filter `/chats` by project &amp; target new chats/topics to a specific project |
| `/chats` · `/join` | Paginated conversation browser (`◀ Prev · Next ▶`); in Forum `#General`, jumps to open topics or auto-creates a topic named after the chat |
| `/sync_topics` | Rename bound Telegram Forum Topics (`editForumTopic`) to match their Antigravity conversation titles |
| `/voice [mode]` | Configure voice replies per chat (`auto` Voice→Voice, `off` Text-Only, `always`, `only` Voice Bubble) |
| `/leave` | Unsubscribe &amp; detach from the current conversation |
| `/new [title]` | Start a fresh Antigravity conversation |
| `/model [id]` | Paginated picker for real Antigravity models (`Orchestrator`, `Neon`, `Carbon`, `Helium`, `Hydrogen`, `Claude 5.5`) |
| `/bind [label]` | Register the current group or Forum Topic as a managed route |
| `/mute` · `/unmute` | Temporarily mute or unmute auto-replies without leaving |
| `/ping` | Instant latency check (`0 tokens`) |
| `/help` | Command overview |

---

## Programmatic SDK &amp; Modular Extensions

Want to build custom bots, CI notifiers, zero-token slash commands, or interactive Telegram Mini App cards on top of **Bridge for Telegram**? Import the zero-dependency ESM SDK (with full TypeScript declarations in `src/sdk/index.d.ts`):

```js
import { createTelegramBridge } from "telegram-bridge/sdk";

const bridge = createTelegramBridge(); // auto-discovers PLUGIN_DATA

// 1. Send a zero-server interactive Mini App table (auto-falls back to standalone .html if >7.5 KB)
await bridge.ui({
  kind: "table",
  title: "Deploy Health",
  data: { columns: ["Service", "Status"], rows: [["API", "Healthy"], ["Worker", "Healthy"]] },
});

// 2. Speak back as a 48 kHz Ogg Opus waveform voice bubble
await bridge.speak({ text: "Deployment finished with all 20 tests passing." });

// 3. Register a custom 0-token slash command (authorized admins only)
const unregister = bridge.registerCommand("ping2", async ({ reply, args }) => {
  await reply(`🏓 Pong ${args || "local"} (0 LLM tokens)`);
}, { description: "Custom health ping" });
```

Clean subpath exports are also available for standalone building blocks: `telegram-bridge/ui`, `telegram-bridge/formatter`, `telegram-bridge/tts`, and `telegram-bridge/security`.

---

## Development &amp; Verification

```bash
npm install
npm run build      # Bundles single-file MCP App HTML + zero-dep Node scripts
npm test           # Runs all unit & SDK integration tests (tests/*.test.mjs)
npm run validate   # Runs: agy plugin validate --strict .
npm run check      # Full build + test + strict validation gate
```

## License &amp; Trademarks

[MIT](LICENSE). Independent open-source project; not affiliated with, endorsed by, or sponsored by Telegram FZ-LLC or Google LLC. Telegram is a trademark of Telegram FZ-LLC.
