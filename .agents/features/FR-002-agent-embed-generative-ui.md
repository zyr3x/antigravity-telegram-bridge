---
id: FR-002
title: "Generative UI <agent-embed> Support (Inline PNG Cards + Sandboxed Mini App)"
status: done
created: 2027-01-02
updated: 2027-01-02
tags:
  - feature
  - ui
  - hooks
  - mini-app
  - security
---

# FR-002: Generative UI `<agent-embed>` Support

## 1. Problem & Goal

- **User Problem:** When an Antigravity agent outputs an inline Generative UI HTML widget via `<agent-embed src="file:///.../card.html"></agent-embed>`, the `Stop` hook passes it through `markdownToTelegramHtml()`, which escapes the tag into raw literal text (`&lt;agent-embed ...&gt;`), leaking the local filesystem path and rendering none of the visual card in Telegram. In addition, `telegram_ui` and `docs/view.html` only support 5 fixed declarative kinds (`table`, `chart`, `diff`, `cards`, `form`) and cannot render custom Antigravity HTML artifacts.
- **Goal:** Automatically detect `<agent-embed src="file:///...html">` tags in `Stop` hook replies (at `0` LLM tokens) and deliver them cleanly in Telegram as a crisp, tightly-cropped Retina PNG card rendered with Antigravity semantic theme variables + an inline `✨ Open Interactive View` Mini App button (with automatic readable-text and standalone `.html` fallbacks), plus first-class `kind: "html"` support in `docs/view.html`, `telegram_ui`, the SDK, and Dashboard Events settings.
- **Non-Goals:** No backend server, no Playwright/Puppeteer npm dependencies, no weakening of `isBlockedMediaPath()` or sandbox isolation, and no arbitrary network access from headless browser renders.

## 2. Docs & Codebase Fact-Finding

- **Relevant ADRs / Gotchas Checked:** `[[ADR-002-zero-server-mini-app-hash-views]]`, `[[ADR-003-zero-dep-esbuild-committed-bundles]]`, `[[mini-app-url-length-budget]]`, `[[is-blocked-media-path-security]]`, `[[test-logic-duplication]]`
- **Affected Files (verified):**
  - `src/core/embed.mjs` (new) — `<agent-embed>` parser, `isBlockedMediaPath()` + `.html`/`.htm` allowlist, Antigravity CSS token shim (`dark`/`light`), zero-dep headless browser Retina PNG renderer (CDP with network isolation + CLI fallback + Tailwind cache), HTML-to-readable-text extractor
  - `src/core/telegram-api.mjs` — add optional `replyMarkup` to `sendMedia()` and `sendBufferDocument()`
  - `src/core/smart-ui.mjs` — render preview for `kind: "html"` in `renderWidgetTelegramPreview()`
  - `src/core/store.mjs` — add `agentEmbedMode` (`"photo_miniapp"`) and `agentEmbedTheme` (`"dark"`) defaults to `events`
  - `docs/view.html` — add sandboxed `<iframe sandbox="allow-scripts">` renderer for `kind: "html"` with live Telegram theme mapping + auto-height + Copy Text
  - `src/hook-runner.mjs` — extract & deliver `<agent-embed>` artifacts in `handleStop()` at `0` LLM tokens
  - `src/mcp/tools.mjs` — add `kind: "html"` (`data.html` / `htmlPath` / `renderPhoto` / `theme`) to `telegram_ui`
  - `src/mcp/ui-actions.mjs` & `src/ui/views/events.mjs` — persist & display `agentEmbedMode` and `agentEmbedTheme` controls
  - `src/sdk/index.mjs` & `src/sdk/index.d.ts` — add `"html"` to `VALID_UI_KINDS`, support `htmlPath`/`renderPhoto`/`theme`, export embed helpers with full TS declarations
  - `skills/telegram-bridge/SKILL.md` — document `<agent-embed>` auto-rendering & `telegram_ui(kind="html")`
  - `tests/embed.test.mjs` (new) — unit, security, hook integration, Mini App codec, and live PNG render tests

## 3. Proposed Design & Slices

- **Slice A (Core & Viewer):** `src/core/embed.mjs`, `src/core/telegram-api.mjs`, `src/core/smart-ui.mjs`, `src/core/store.mjs`, `docs/view.html`
- **Slice B (Hooks, MCP, Dashboard, SDK, Skill):** `src/hook-runner.mjs`, `src/mcp/tools.mjs`, `src/mcp/ui-actions.mjs`, `src/ui/views/events.mjs`, `src/sdk/index.mjs`, `src/sdk/index.d.ts`, `skills/telegram-bridge/SKILL.md`
- **Slice C (Tests & Validation):** `tests/embed.test.mjs`, `npm run build && npm run check`

## 4. End-User Acceptance Checklist (Mandatory)

- [x] **Journey 1 — Inline `<agent-embed>` Auto-Delivery (`Stop` hook):** An assistant response containing `<agent-embed src="file:///.../card.html"></agent-embed>` strips the raw tag (no path leak), renders a tightly-cropped 2x Retina PNG card with Antigravity semantic theme variables, sends it via `sendPhoto` with `✨ Open Interactive View` button (DM `web_app` / group `url`, or standalone `.html` if > `7500` chars), and falls back cleanly to structured readable text if no browser binary is found — **Why:** Status cards appear immediately inline in Telegram while interactive widgets remain 1 tap away at `0` LLM tokens — **Code Path Verified:** `src/hook-runner.mjs#L268-L558`, `src/core/embed.mjs#L156-L759`
- [x] **Journey 2 — Explicit `telegram_ui(kind="html")` & SDK `bridge.ui({ kind: "html" })`:** Agents and SDK callers can push raw HTML or an `.html` file path as an interactive HTML view (with optional PNG preview + Mini App button / standalone `.html` fallback) — **Why:** Enables proactive custom visual cards & dashboards — **Code Path Verified:** `src/mcp/tools.mjs#L706-L855`, `src/sdk/index.mjs#L515-L654`
- [x] **Journey 3 — Sandboxed Mini App Rendering (`docs/view.html`):** Opening `view.html#p=...` with `kind: "html"` renders inside `<iframe sandbox="allow-scripts">` (no `allow-same-origin`), injects Antigravity CSS variables mapped to Telegram theme colors, auto-resizes height, and offers 1-tap Copy Text — **Why:** Full visual parity + XSS/origin isolation — **Code Path Verified:** `docs/view.html#L815-L971`
- [x] **Journey 4 — Dashboard Events Controls:** User can switch `agentEmbedMode` (`photo_miniapp` / `photo` / `miniapp` / `off`) and `agentEmbedTheme` (`dark` / `light`) live from Dashboard → Events — **Why:** Full user control without editing config files — **Code Path Verified:** `src/ui/views/events.mjs#L112-L176`, `src/mcp/ui-actions.mjs#L364-L377`
- [x] **Zero-Idle-Token & Security Check:** `isBlockedMediaPath()` + `.html`/`.htm` allowlist + `256 KB` size cap enforced on every embed read; headless Chrome blocks all non-allowlisted URLs; no polling CRONs; no private paths/tokens — **Code Path Verified:** `src/core/embed.mjs#L190-L239`, `src/core/embed.mjs#L502-L579`
- [x] **Strict Validation Gate:** `npm run check` (`npm run build && npm test && agy plugin validate --strict .`) exits `0` with `0` warnings.

## 5. Risks & Rollback

- **Live Sidecar / Breaking Risk:** New config keys (`events.agentEmbedMode`, `events.agentEmbedTheme`) are backwards-compatible via `deepMergeConfig()`. Headless Chrome errors always fail open to readable text + Mini App.
- **Rollback Plan:** Revert merge commit on `main` and run `npm run build` so Sidecar auto-reloads cleanly.
