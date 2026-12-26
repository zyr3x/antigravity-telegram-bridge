---
title: Mini App URL Length Budget and Group vs. DM Button Types
updated: 2026-12-26
tags:
  - gotcha
  - ui
  - smart-ui
  - telegram-api
---

# Gotcha: `MAX_WEBAPP_URL_LEN` Budget & `web_app` Button Restrictions

**Sources:** `src/core/smart-ui.mjs#L5-L27`, `src/mcp-server.mjs#L1066-L1094`, `src/core/router.mjs#L1032-L1051`

## 1. `MAX_WEBAPP_URL_LEN` (`7500` chars)

Telegram rejects oversized inline keyboard button URLs. `src/core/smart-ui.mjs#L6` enforces `MAX_WEBAPP_URL_LEN = 7500` on the final `https://zyr3x.github.io/antigravity-telegram-bridge/view.html#p=<deflate-base64url>` string.

- **Fallback in `telegram_ui` (`src/mcp-server.mjs#L1079-L1094`):** When `viewerUrl.length > MAX_WEBAPP_URL_LEN`, automatically switch to `deliveryMode = "standalone_html"`, inject `window.__INLINE_UI_PAYLOAD__ = ...` into `VIEWER_HTML`'s `/* __INLINE_PAYLOAD_SLOT__ */` marker (escaping `</script>` as `<\/script>`), and send a self-contained `.html` file via `sendBufferDocument`.
- **Fallback in `sui:diff` callback (`src/core/router.mjs#L1044-L1051`):** When an interactive Git diff exceeds `MAX_WEBAPP_URL_LEN`, send the raw `.diff` attachment instead of failing.
- **Do not raise `MAX_WEBAPP_URL_LEN` casually** or drop the fallback branch — keep `collectWorkspaceGitDiff` (`maxBytes = 14_000`) bounded and verify both branches in tests.

## 2. `web_app` Buttons Work Only in Private 1:1 Chats

Telegram Bot API rejects inline `{ web_app: { url } }` buttons in groups, supergroups, and Forum Topics.

- **Invariant:** Check `const isPrivateDm = !String(chatId).startsWith("-") && threadId == null;` (`src/mcp-server.mjs#L1066`, `src/core/router.mjs#L1033`).
  - Private DM → `{ text, web_app: { url } }` (native Mini App sheet)
  - Group / Forum Topic → `{ text, url }` (seamless Telegram in-app browser launch)

## 3. Inflate Bomb Guard

`decodeUiFragment()` (`src/core/smart-ui.mjs#L18-L22`) passes `{ maxOutputLength: 2 * 1024 * 1024 }` to `zlib.inflateRawSync` — preserve this cap to prevent decompression bombs.

- **Related:** [[ADR-002-zero-server-mini-app-hash-views]], [[test-logic-duplication]]
