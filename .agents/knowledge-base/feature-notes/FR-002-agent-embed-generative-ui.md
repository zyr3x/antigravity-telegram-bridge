---
title: "FR-002 Shipped: Generative UI <agent-embed> Support"
updated: 2027-01-02
tags:
  - feature-note
  - ui
  - hooks
  - mini-app
  - security
---

# FR-002: Generative UI `<agent-embed>` Support

- **Spec:** `.agents/features/FR-002-agent-embed-generative-ui.md`
- **What Shipped:**
  - `src/core/embed.mjs`: Zero-dependency `<agent-embed src="file:///...html">` parser (ignores fenced/inline code), `isBlockedMediaPath()` + `.html`/`.htm` allowlist + `256 KB` cap, Antigravity semantic CSS theme shim (`dark`/`light`), disk-cached `tailwindcss.min.js`, network-isolated headless Chromium Retina PNG renderer (CDP with `Fetch.failRequest` + CLI fallback), and readable text extractor.
  - `src/hook-runner.mjs`: `handleStop()` automatically strips raw `<agent-embed>` tags, renders inline Retina PNG cards + `✨ Open Interactive View` Mini App button (DM `web_app` / group `url`, or standalone `.html` if `> 7500` chars), combines single PNG + short text into one Photo message, and gracefully degrades to readable text when no local browser exists (`0` LLM tokens).
  - `docs/view.html`: Added `kind: "html"` renderer inside a sandboxed `<iframe sandbox="allow-scripts">` (no `allow-same-origin`) with Antigravity CSS token sync, `themechange`, auto-height `postMessage`, theme toggle, and 1-tap Copy Text.
  - `src/mcp/tools.mjs`, `src/sdk/index.mjs`, `src/sdk/index.d.ts`: Added `kind: "html"` (`htmlPath` / `data.html` / `renderPhoto` / `theme`) and exported embed utilities with full TS parity.
  - `src/ui/views/events.mjs`, `src/mcp/ui-actions.mjs`, `src/core/store.mjs`: Added `events.agentEmbedMode` (`photo_miniapp` | `photo` | `miniapp` | `off`) and `events.agentEmbedTheme` (`dark` | `light`) controls.
- **Related:** [[ADR-002-zero-server-mini-app-hash-views]], [[mini-app-url-length-budget]], [[is-blocked-media-path-security]]
