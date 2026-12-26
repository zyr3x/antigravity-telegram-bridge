# PROJECT_MAP.md — Bridge for Telegram (`v2.4.0`)

Fast 1-read architecture, module index, ownership boundaries, and verification guide for `antigravity-telegram-bridge`.

---

## 1. Runtime Architecture (Zero Idle Tokens)

```
Telegram Bot API (api.telegram.org)
   │
   ├── long-polling (getUpdates, 0 LLM tokens)
   │      ▼
   │   scripts/sidecar-daemon.mjs  (src/sidecar-daemon.mjs)
   │      ├─ single-poller lock (poller.lock.json), 409 backoff, album coalescing
   │      ├─ auto-restarts when bundle mtime changes
   │      └─ delegates updates -> src/core/router.mjs
   │            ├─ local slash cmds (/menu,/chats,/model,/voice,/bind,/mute,/ping) -> 0 tokens
   │            ├─ interactive callbacks (pagination, smart UI, forms, asks) -> 0 tokens
   │            └─ agent prompts -> src/core/agentapi.mjs -> Antigravity Conversation
   │
   ├── Lifecycle Hooks (hooks.json -> scripts/hook-runner.mjs -> src/hook-runner.mjs)
   │      ├─ SessionStart -> registers session; injects 1-line hint ONLY if bound
   │      ├─ PreToolUse   -> throttled live progress edit (progressThrottleMs)
   │      ├─ PostToolUse  -> fast exit on success; error alert on failure
   │      └─ Stop         -> extracts reply from transcript.jsonl -> HTML/Smart Deck/TTS Voice
   │
   └── MCP Server + UI (mcp_config.json -> scripts/mcp-server.mjs -> src/mcp-server.mjs)
          ├─ 5 model-visible tools: open_dashboard, telegram_send, telegram_ask, telegram_routes, telegram_ui
          ├─ 1 app-only controller: ui_action (hidden from model context)
          └─ 2 ui:// MCP App resources: Dashboard (src/ui/dashboard.*) & Status Card (src/ui/status-card.*)
```

---

## 2. Core Modules (`src/core/`)

| File | Lines | Responsibility | Key Exports / Anchors |
| --- | --- | --- | --- |
| `src/core/paths.mjs` | 101 | Canonical `PLUGIN_DATA` resolution (env > `--data-dir` > `PLUGIN_DATA` > `~/.gemini/.telegram-bridge-datadir` pointer > default) | `resolveDataDir` (L56), `getDataPaths` (L89) |
| `src/core/store.mjs` | 530 | Atomic `0600` JSON persistence (`config.json`, `state.json`, `events.jsonl`), pruning, pairing TTL/lockout, route & voice resolution, quiet hours, poller lease, v1 `.env` migration | `createDefaultConfig` (L14), `createDefaultState` (L51), `loadConfig`/`saveConfig`/`updateConfig` (L143-L159), `loadState`/`saveState`/`updateState` (L161-L228), `appendEvent`/`readEvents` (L230-L276), `resolveEffectiveVoiceMode` (L307), `acquirePollerLock`/`readPollerLock`/`releasePollerLock` (L431-L474), `detectLegacyEnv` (L479) |
| `src/core/telegram-api.mjs` | 476 | Direct `fetch` wrapper for `api.telegram.org`, secret redaction, retries, HTML fallback, media uploads (`sendVoice`/`sendVideoNote`/etc.), attachment inspection & `<20 MB` download | `redactToken` (L7), `getMe` (L103), `setMyCommands` (L107), `getUpdates` (L111), `sendMessage` (L123), `editMessageText` (L167), `createForumTopic` (L221), `sendMedia` (L259), `extractAttachmentInfo` (L292), `downloadAttachment` (L365), `sendBufferDocument` (L436), `buildInlineKeyboard` (L458) |
| `src/core/agentapi.mjs` | 299 | Live `agy models` discovery, `ANTIGRAVITY_AGENTAPI_EXE` subcommand dispatch, `ConversationService` HTTP fallback, stale `ANTIGRAVITY_PROJECT_ID` recovery, `--as-user` fallback | `DEFAULT_ANTIGRAVITY_MODELS` (L13), `parseAgyModelsOutput` (L34), `discoverAvailableModels` (L55), `resolveAgentApiInvocation` (L83), `listAntigravityConversations` (L181), `createAntigravityConversation` (L197), `sendToAntigravityConversation` (L256), `getAgentApiDiagnostics` (L291) |
| `src/core/router.mjs` | 1629 | Full inbound Telegram state machine: 1-tap pairing, auth checks, in-place paginated `/menu` / `/chats` / `/model` / `/voice` screens, callback queries (`sui:*`, `ask:*`, menus), Reply-to-Route, rich media & album prompt assembly | `BOT_COMMANDS` (L42), `handlePairing` (L188), `sendChatsPicker` (L287), `sendModelsPicker` (L356), `sendVoiceSettingsPicker` (L403), `sendStatusMessage` (L451), `handleLocalCommand` (L494), `handleCallbackQuery` (L749), `dispatchPromptToAgent` (L1206), `processTelegramUpdate` (L1340) |
| `src/core/formatter.mjs` | 159 | Markdown → Telegram-safe HTML converter (stashes code blocks/links, escapes raw `<>&`, strips `file://` hrefs) & balanced chunk splitter under 4096 chars | `LEVEL_PREFIXES` (L1), `escapeHtml` (L9), `markdownToTelegramHtml` (L25), `splitMarkdownForTelegram` (L90), `formatWithLevel` (L156) |
| `src/core/smart-ui.mjs` | 253 | Zero-server Mini App URL `#p=` DEFLATE+base64url codec, smart reply pattern detector (`PLAN`, `Option A–D`, `CHANGE`), deck keyboard builder, workspace `git diff` collector & widget HTML preview | `DEFAULT_VIEWER_URL` (L5), `MAX_WEBAPP_URL_LEN` (L6), `encodeUiFragment`/`decodeUiFragment` (L12-L21), `buildViewerUrl` (L24), `analyzeAssistantReply` (L45), `buildDeckKeyboard` (L83), `collectWorkspaceGitDiff` (L137), `parseUnifiedDiffFiles` (L171), `renderWidgetTelegramPreview` (L196) |
| `src/core/transcript.mjs` | 102 | Walks backwards in Antigravity `transcript.jsonl` to last `USER_INPUT` boundary; resolves `truncated_fields` from sibling `transcript_full.jsonl` | `extractLastAssistantTurn` (L39) |
| `src/core/tts.mjs` | 352 | Speech synthesis (`gemini-3.8-flash-tts` + zero-key macOS `say` / Windows SAPI / Linux `espeak-ng`), Markdown-to-speech sanitizer, FFmpeg 48 kHz mono Ogg Opus transcoding | `resolveFfmpegBin` (L27), `stripMarkdownForSpeech` (L47), `ensureVoiceOggOpus` (L83), `synthesizeSpeech` (L312) |

---

## 3. Entrypoints & Generated Bundles

| Source File | Built Artifact (Committed — Never Edit Manually) | Purpose |
| --- | --- | --- |
| `src/mcp-server.mjs` (1781 L) | `scripts/mcp-server.mjs` | Stdio MCP server (`open_dashboard` L388, `telegram_send` L438, `telegram_ask` L698, `telegram_routes` L850, `telegram_ui` L961, `ui_action` L1156), `isBlockedMediaPath` (L100), `buildSnapshot` (L143, version L193), `McpServer` (version L325), `pollUpdatesOnceIfUnowned` (L237) |
| `src/sidecar-daemon.mjs` (211 L) | `scripts/sidecar-daemon.mjs` | Long-polling daemon (`hasBundleUpdatedOnDisk` L31, `runLoop` L56, 409 backoff L111, offset-before-process L128, 350 ms album coalescing L137) |
| `src/hook-runner.mjs` (468 L) | `scripts/hook-runner.mjs` | Stdin/stdout hook dispatcher (`session-start` L67, `pre-tool` L112, `post-tool` L144, `stop` L184) — always fails open (`exit 0`) |
| `scripts/build.mjs` (92 L) | — | esbuild bundler: compiles browser UI + `docs/view.html` into `src/ui/generated-html.mjs`, and bundles 3 zero-dep Node ESM scripts into `scripts/*.mjs` |

---

## 4. UI & Public Static Site (`src/ui/` & `docs/`)

| File | Lines | Purpose |
| --- | --- | --- |
| `src/ui/dashboard.mjs` / `.html` / `.css` | 1528 / 58 / 626 | Full-page & side-panel MCP App Dashboard (Setup Wizard, Overview, Capture Inbox, Chats & Topics Routes, Events & Voice/TTS, Live Feed) |
| `src/ui/status-card.mjs` / `.html` | 77 / 86 | Compact inline status card rendered in chat after MCP tool calls |
| `src/ui/logo-64.png` | binary | Base64-inlined logo for MCP App HTML (`scripts/build.mjs`) |
| `src/ui/generated-html.mjs` | 4 (generated) | Auto-generated single-file `DASHBOARD_HTML`, `STATUS_CARD_HTML`, `VIEWER_HTML` — **never hand-edit** |
| `docs/index.html` | 1060 | GitHub Pages flagship landing page with live interactive Mini App Playground |
| `docs/view.html` | 705 | Zero-server Telegram Mini App viewer (inflates `#p=...` or reads `window.__INLINE_UI_PAYLOAD__` in standalone HTML fallback) |
| `docs/privacy.html` | 60 | Public Privacy Policy linked in Marketplace submission |

---

## 5. Plugin Manifests, Hooks, Skill, Tests & CI

| File | Purpose |
| --- | --- |
| `plugin.json` | Antigravity plugin manifest (`name: "telegram-bridge"`, `version`, `displayName`, `logo`, `suggestedPrompts`) — **version sync target #1** |
| `package.json` | Build/test/validate scripts (`build`, `test`, `validate`, `check`) & devDependencies (`esbuild`, MCP SDK, `zod`) — **version sync target #2** |
| `mcp_config.json` | Launches `node ${PLUGIN_ROOT}/scripts/mcp-server.mjs --data-dir ${PLUGIN_DATA}` |
| `hooks.json` | Registers `SessionStart`, `PreToolUse`, `PostToolUse`, `Stop` commands against `./scripts/hook-runner.mjs` |
| `sidecars/telegram-listener/sidecar.json` | Sidecar descriptor (`command: "node"`, `args: ["../../scripts/sidecar-daemon.mjs"]`, `restart_policy: "always"`) |
| `skills/telegram-bridge/SKILL.md` | **End-user** agent skill shipped with the plugin (never put internal dev-harness docs here) |
| `tests/core.test.mjs` (1108 L) | 15 integration/unit tests covering formatter, store, transcript, hooks, MCP stdio protocol, router, sidecar boot, security, agentapi, paginated menus, voice/TTS, smart-ui, and rich media |
| `.github/workflows/validate.yml` | CI on `main`/PR: `npm ci`, `npm run build`, `git diff --exit-code scripts/ src/ui/generated-html.mjs`, `npm test` |
| `.github/workflows/release.yml` | Automated GitHub Release publisher on pushed `v*` tags (runs `npm ci && npm test`, publishes `--latest` release) |

---

## 6. Runtime Data Directory (`PLUGIN_DATA`)

Resolved by `src/core/paths.mjs` (`resolveDataDir`), defaulting to `~/.gemini/antigravity/plugin_data/telegram-bridge` (or overridden via `TG_BRIDGE_DATA_DIR` in tests):

- `config.json` (`0600`) — bot token, admins, routes, event flags, TTS settings (**never log or commit**)
- `state.json` (`0600`) — `offset`, `pairing`, `sessions`, `messageMap`, `inbox`, `pendingAsks`, `decks`, `pendingForms`, `availableModels`, `stats`, `daemon`
- `events.jsonl` (`0600`) — rolling JSONL feed (last 250 events) for live debugging
- `poller.lock.json` (`0600`) — single-poller lease (`pid`, `owner`, `acquiredAt`, `heartbeatAt`)
- `uploads/` — downloaded Telegram attachments (`.ogg`, `.mp4`, photos, documents)

---

## 7. Quick Verification Commands

- `npm run build` — rebuild `src/ui/generated-html.mjs` and zero-dep `scripts/*.mjs`
- `npm test` — run `node --test tests/*.test.mjs`
- `npm run validate` — run `agy plugin validate --strict .`
- `npm run check` — full gate (`build` + `test` + `validate`, must exit 0 with 0 warnings)
