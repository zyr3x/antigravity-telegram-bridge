---
id: ADR-002
title: Zero-Server Interactive Telegram Mini App Views via URL Hash Payloads
status: Accepted
date: 2026-12-26
tags:
  - adr
  - ui
  - mini-app
  - privacy
---

# ADR-002: Zero-Server Interactive Telegram Mini App Views via `#p=` Fragments

## Context

Users wanted rich interactive replies inside Telegram (sortable/searchable tables, KPI charts, collapsible syntax-colored Git diffs, card boards, and 1-tap multi-field forms) without hosting a backend server, database, or cloud relay that sees user code or private data.

## Decision

Encode declarative UI specs into the `#p=` URL fragment of a single static viewer hosted on GitHub Pages (`docs/view.html`, URL `https://zyr3x.github.io/antigravity-telegram-bridge/view.html`):

1. **Client-Side Compression:** `src/core/smart-ui.mjs` (`encodeUiFragment`, L12-L16) serializes the widget JSON, compresses it with raw DEFLATE (`zlib.deflateRawSync`, level `9`), and encodes as `base64url` into `#p=<payload>`.
2. **Privacy by Transport Guarantee:** Per RFC 3986, HTTP `#fragment` identifiers are never transmitted to static web servers; GitHub Pages only serves the static `docs/view.html` shell while the Telegram WebView decodes the payload locally.
3. **Automatic Large-Payload Fallback:** When the encoded URL exceeds `MAX_WEBAPP_URL_LEN` (`7500` chars), `telegram_ui` (`src/mcp-server.mjs#L1071-L1094`) injects the payload into `VIEWER_HTML`'s `/* __INLINE_PAYLOAD_SLOT__ */` slot and sends a self-contained offline `.html` document via `sendBufferDocument`.
4. **Form Return Path Without a Server:** Interactive `form` views encode compact answers into Telegram deep links (`/start ui_<formId>_<b64>`), which `src/core/router.mjs` decodes via `decodeCompactFormSubmission` and routes back to the bound conversation.

## Consequences

- **Positive:** `100%` local-first, zero server operating cost, zero telemetry/storage of user data, works directly inside Telegram Mini Apps (1:1 DMs) and in-app browser (groups/topics).
- **Trade-offs:** Subject to Telegram inline-button URL length limits and private-chat `web_app` restrictions (documented in [[mini-app-url-length-budget]]).
- **Related:** [[mini-app-url-length-budget]], [[ADR-003-zero-dep-esbuild-committed-bundles]]
