# PROJECT_MAP.md — Bridge for Telegram (`v2.6.0`)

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
   │      └─ delegates updates -> src/core/router.mjs (facade)
   │            ├─ src/core/router/registry.mjs  -> built-in + SDK custom commands & middlewares
   │            ├─ src/core/router/menus.mjs     -> paginated /chats, /model, /voice, /status screens
   │            ├─ src/core/router/commands.mjs  -> pairing & local/custom commands (0 tokens)
   │            ├─ src/core/router/callbacks.mjs -> inline menus, smart decks, approvals (0 tokens)
   │            └─ src/core/router/dispatch.mjs  -> rich media/albums -> src/core/agentapi.mjs
   │
   ├── Lifecycle Hooks (hooks.json -> scripts/hook-runner.mjs -> src/hook-runner.mjs)
   │      ├─ SessionStart -> registers session; injects 1-line hint ONLY if bound
   │      ├─ PreToolUse   -> throttled live progress edit (progressThrottleMs)
   │      ├─ PostToolUse  -> fast exit on success; error alert on failure
   │      └─ Stop         -> extracts reply from transcript.jsonl -> HTML/Smart Deck/TTS Voice
   │
   ├── MCP Server + UI (mcp_config.json -> scripts/mcp-server.mjs -> src/mcp-server.mjs)
   │      ├─ src/mcp/snapshot.mjs   -> buildSnapshot, model discovery, fallback poller, route resolver
   │      ├─ src/mcp/tools.mjs      -> 5 model-visible tools (open_dashboard, telegram_send/ask/routes/ui)
   │      ├─ src/mcp/ui-actions.mjs -> app-only ui_action controller (18 actions, hidden from model)
   │      └─ 2 ui:// MCP App resources -> Dashboard (src/ui/dashboard.mjs + views/*) & Status Card
   │
   └── Programmatic SDK (src/sdk/index.mjs + src/sdk/index.d.ts)
          └─ createTelegramBridge() + custom command/middleware hooks + functional utilities
```

---

## 2. Core Modules (`src/core/`)

| File | Lines | Responsibility | Key Exports / Anchors |
| --- | --- | --- | --- |
| `src/core/paths.mjs` | 101 | Canonical `PLUGIN_DATA` resolution (env > `--data-dir` > `PLUGIN_DATA` > `~/.gemini/.telegram-bridge-datadir` > default) | `resolveDataDir` (L56), `getDataPaths` (L89) |
| `src/core/security.mjs` | 51 | Exfiltration guard blocking `config.json`, `.ssh`, `.aws`, `.gnupg`, `.kube`, `.env*`, keys/certs | `isBlockedMediaPath` (L19) |
| `src/core/store.mjs` | 530 | Atomic `0600` JSON persistence (`config.json`, `state.json`, `events.jsonl`), pruning, pairing TTL/lockout, routes, voice resolution, quiet hours, poller lease | `createDefaultConfig` (L14), `createDefaultState` (L51), `loadConfig`/`saveConfig`/`updateConfig`, `loadState`/`saveState`/`updateState`, `resolveEffectiveVoiceMode`, `acquirePollerLock` |
| `src/core/telegram-api.mjs` | 476 | Direct `fetch` wrapper for `api.telegram.org`, token redaction, retries, HTML fallback, media uploads, attachment download (`<20 MB`) | `redactToken` (L7), `getMe`, `setMyCommands`, `getUpdates`, `sendMessage`, `editMessageText`, `createForumTopic`, `sendMedia`, `extractAttachmentInfo`, `downloadAttachment`, `sendBufferDocument`, `buildInlineKeyboard` |
| `src/core/agentapi.mjs` | 299 | Live `agy models` discovery, `ANTIGRAVITY_AGENTAPI_EXE` subcommand dispatch, `ConversationService` fallback, stale `ANTIGRAVITY_PROJECT_ID` retry, `--as-user` fallback | `DEFAULT_ANTIGRAVITY_MODELS`, `parseAgyModelsOutput`, `discoverAvailableModels`, `resolveAgentApiInvocation`, `listAntigravityConversations`, `createAntigravityConversation`, `sendToAntigravityConversation` |
| `src/core/embed.mjs` | 770 | Generative UI `<agent-embed>` parser, `isBlockedMediaPath()` + `.html` guard, Antigravity theme shim, offline Tailwind cache, zero-dep headless Chromium Retina PNG renderer & text fallback | `extractAgentEmbeds`, `resolveSafeEmbedHtml`, `extractHtmlReadableText`, `wrapAntigravityHtml`, `findHeadlessBrowser`, `renderHtmlToPng`, `buildEmbedViewerPayload` |
| `src/core/formatter.mjs` | 159 | Markdown → Telegram-safe HTML converter & balanced chunk splitter under 4096 chars | `LEVEL_PREFIXES`, `escapeHtml`, `markdownToTelegramHtml`, `splitMarkdownForTelegram`, `formatWithLevel` |
| `src/core/smart-ui.mjs` | 253 | Zero-server Mini App `#p=` DEFLATE+base64url codec, smart reply detector (`PLAN`/`Option A–D`/`CHANGE`), deck keyboard builder, workspace `git diff` collector & previews | `DEFAULT_VIEWER_URL`, `MAX_WEBAPP_URL_LEN`, `encodeUiFragment`, `decodeUiFragment`, `buildViewerUrl`, `analyzeAssistantReply`, `buildDeckKeyboard`, `collectWorkspaceGitDiff`, `parseUnifiedDiffFiles`, `renderWidgetTelegramPreview` |
| `src/core/transcript.mjs` | 102 | Extracts latest assistant turn from `transcript.jsonl`, resolving `truncated_fields` via `transcript_full.jsonl` | `extractLastAssistantTurn` (L39) |
| `src/core/tts.mjs` | 352 | Speech synthesis (`gemini-3.8-flash-tts` + zero-key OS TTS), Markdown sanitizer, FFmpeg 48 kHz mono Ogg Opus transcoding | `resolveFfmpegBin`, `stripMarkdownForSpeech`, `ensureVoiceOggOpus`, `synthesizeSpeech` |

### Modular Router (`src/core/router.mjs` + `src/core/router/`)

| File | Lines | Responsibility | Key Exports |
| --- | --- | --- | --- |
| `src/core/router.mjs` | 148 | Backwards-compatible facade orchestrating updates (callbacks → pairing → bot/admin gate → middleware → forms → commands → dispatch) | `processTelegramUpdate`, re-exports all `registry.mjs` APIs |
| `src/core/router/registry.mjs` | 141 | Built-in `BOT_COMMANDS` + zero-token custom slash-command & update-middleware extension registry | `BOT_COMMANDS`, `registerRouterCommand`, `unregisterRouterCommand`, `getRegisteredCommand`, `getAllBotCommands`, `registerUpdateMiddleware`, `unregisterUpdateMiddleware`, `getRegisteredMiddlewares`, `clearRouterExtensions` |
| `src/core/router/forum.mjs` | 380 | Forum Topic Hub mode (`#General` auto-spawn topics named after bound chats, `threadId=1` normalization, 1:1 locked sub-topics, `editForumTopic` title sync) | `normalizeForumThreadId`, `getForumContext`, `openConversationAsForumTopic`, `createTopicRouteForNewChat`, `syncForumTopicNames`, `sendTopicLockedNotice` |
| `src/core/router/menus.mjs` | 470 | In-place paginated `/chats`, `/model`, `/voice`, `/status` screens (plus Forum Hub `#General` & locked sub-topic menus) | `extractCommand`, `ensureRoute`, `deliverMenuScreen`, `sendChatsPicker`, `sendModelsPicker`, `sendVoiceSettingsPicker`, `sendStatusMessage` |
| `src/core/router/commands.mjs` | 401 | 1-tap pairing, built-in local slash commands, and custom SDK command execution | `handlePairing`, `handleLocalCommand` |
| `src/core/router/callbacks.mjs` | 496 | Inline keyboard callbacks (`act:*`, `chpg:*`, `mdpg:*`, `vc:*`, `sw:*`, `md:*`, `sui:*`, `ask:*`) | `handleCallbackQuery` |
| `src/core/router/dispatch.mjs` | 377 | Rich media extraction (`video_note`, albums, stickers, GPS, contacts, polls, `>20 MB`), Reply-to-Route, inbox capture & agent prompt dispatch | `dispatchPromptToAgent`, `handleInboundMessageDispatch` |

---

## 3. MCP Server, Programmatic SDK & Generated Bundles

| File | Lines | Built Artifact / Role |
| --- | --- | --- |
| `src/mcp-server.mjs` | 133 | Lean entrypoint (`SERVER_VERSION = "2.4.0"`, `createMcpServer()`, `ui://` resources, `isBlockedMediaPath` re-export, symlink-safe direct execution) → `scripts/mcp-server.mjs` |
| `src/mcp/snapshot.mjs` | 242 | `createSnapshotController({ dataDir, version })` (`buildSnapshot`, `triggerBackgroundModelDiscovery`, `pollUpdatesOnceIfUnowned`, `resolveTargetRoute`, `syncBotCommandsOnce`) |
| `src/mcp/tools.mjs` | 809 | `registerModelTools(server, ctx)` (`open_dashboard`, `telegram_send`, `telegram_ask`, `telegram_routes`, `telegram_ui`) |
| `src/mcp/ui-actions.mjs` | 666 | `registerUiActions(server, ctx)` (app-only `ui_action` controller with 18 dashboard actions) |
| `src/sidecar-daemon.mjs` | 211 | Long-polling daemon (`hasBundleUpdatedOnDisk`, `409` backoff, offset-before-process, album coalescing) → `scripts/sidecar-daemon.mjs` |
| `src/hook-runner.mjs` | 468 | Stdin/stdout hook dispatcher (`session-start`, `pre-tool`, `post-tool`, `stop`) — always fails open → `scripts/hook-runner.mjs` |
| `src/sdk/index.mjs` | 793 | Zero-dep programmatic ESM SDK (`createTelegramBridge()` + 32 functional re-exports; exported via `package.json` `exports`) |
| `src/sdk/index.d.ts` | 523 | Complete TypeScript definitions for all 33 SDK exports and widget/extension types |
| `scripts/build.mjs` | 92 | esbuild bundler compiling `src/ui/` + `docs/view.html` into `src/ui/generated-html.mjs` and zero-dep `scripts/*.mjs` |

---

## 4. Dashboard UI & Public Static Site (`src/ui/` & `docs/`)

| File | Lines | Purpose |
| --- | --- | --- |
| `src/ui/dashboard.mjs` | 284 | Lean MCP App shell (`App`, RPC `callAction`, live polling, tabs, header, theme host context) |
| `src/ui/lib/dom.mjs` | 104 | Safe `textContent`-only DOM builder (`el`), `showToast`, `relTime`, `getModelOptions`, `computeSnapshotSig`, `isUserEditing` |
| `src/ui/views/{wizard,overview,inbox,routes,events,feed}.mjs` | 100–288 each | Modular per-tab view renderers (`wizard` 217L, `overview` 230L, `inbox` 155L, `routes` 287L, `events` 288L, `feed` 100L) |
| `src/ui/dashboard.html` / `.css` | 58 / 626 | Dashboard markup & styles |
| `src/ui/status-card.mjs` / `.html` | 77 / 86 | Compact inline status card rendered in chat after MCP tool calls |
| `src/ui/generated-html.mjs` | 4 (generated) | Auto-generated single-file `DASHBOARD_HTML`, `STATUS_CARD_HTML`, `VIEWER_HTML` — **never hand-edit** |
| `docs/index.html` | 970 | Flagship dark landing page with optical glass hero (`docs/hero-bg.webp`), ambient canvas, 3D showcase stage, and 5-view live cockpit |
| `docs/view.html` | 756 | Zero-server Telegram Mini App viewer (`hashchange` + `postMessage` theme/height sync, `#p=` DEFLATE decoder & standalone HTML fallback) |
| `docs/privacy.html` | 60 | Public Privacy Policy linked in Marketplace submission |

---

## 5. Manifests, Tests, Runtime Data & Verification

| File | Purpose |
| --- | --- |
| `plugin.json` / `package.json` | Plugin manifest & package metadata (`exports`, `types`, `build`, `test`, `validate`, `check`) — version synced with `SERVER_VERSION` in `src/mcp-server.mjs` |
| `mcp_config.json` / `hooks.json` / `sidecars/telegram-listener/sidecar.json` | Antigravity plugin runtime wiring |
| `skills/telegram-bridge/SKILL.md` | **End-user** agent skill shipped with the plugin (never put internal dev-harness docs here) |
| `tests/core.test.mjs` (1108 L) | 15 core/integration tests (formatter, store, transcript, hooks, MCP stdio, router, sidecar, security, agentapi, menus, voice/TTS, smart-ui, rich media) |
| `tests/sdk.test.mjs` (507 L) | 5 SDK & extension tests (`createTelegramBridge`, `isBlockedMediaPath`, `ui()` DM/group/standalone fallback, custom commands & middlewares, `.d.ts` & `package.json` export parity) |
| `tests/embed.test.mjs` (335 L) | 6 `<agent-embed>` tests (code-block-safe extraction, security/extension/size guards, theme wrap & `#p=` roundtrip, live Chromium Retina PNG render, `Stop` hook delivery modes, SDK `ui(kind='html')`) |
| `tests/forum-hub.test.mjs` (340 L) | 4 Forum Topic Hub tests (`threadId=1` normalization, `#General` auto-spawn & jump reuse, sub-topic 1:1 lock, `/sync_topics` rename, direct `#General` prompt spawn) |
| `tests/projects.test.mjs` (215 L) | Project discovery (`getMergedProjects`), `/projects` picker, project-filtered `/chats`, and `projectId`-scoped conversation/topic creation |
| `.github/workflows/{validate,release}.yml` | CI bundle-parity + test gate and automated GitHub Release publisher on `v*` tags |

- **Runtime Data (`PLUGIN_DATA`):** `config.json` (`0600`), `state.json` (`0600`), `events.jsonl` (`0600`), `poller.lock.json` (`0600`), `uploads/`.
- **Verification Gate:** `npm run check` (`npm run build && npm test && agy plugin validate --strict .` — must pass with `0` errors and `0` warnings).
