---
title: Exfiltration Guard on telegram_send(mediaPath)
updated: 2026-12-26
tags:
  - gotcha
  - security
  - mcp
---

# Gotcha: `isBlockedMediaPath()` Security Guardrail

**Sources:** `src/core/security.mjs#L19-L51` (re-exported at `src/mcp-server.mjs#L17`; enforced in `telegram_send` at `src/mcp/tools.mjs` and in SDK `bridge.send()` at `src/sdk/index.mjs#L197`)

## Why It Exists

`telegram_send` accepts an arbitrary local `mediaPath` to send photos, voice notes, videos, or documents. Without path validation, a prompt-injected agent could exfiltrate the user's Telegram bot token (`PLUGIN_DATA/config.json`), SSH keys, cloud credentials, or `.env` files directly to a Telegram chat.

## Enforced Denylist

`isBlockedMediaPath(filePath, pluginDataDir)` resolves the canonical path via `path.resolve()` and blocks:

1. **Plugin credential store:** `<pluginDataDir>/config.json` (contains `botToken` and optional `tts.geminiApiKey`).
2. **Sensitive home directories & configs:** `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`, `~/.gemini/config/config.json`.
3. **Sensitive filenames & extensions:** `.env`, `.env.*`, `.netrc`, `.npmrc`, `.pypirc`, `id_rsa`, `id_ed25519`, `credentials.json`, and `*.pem`, `*.key`, `*.p12`, `*.pfx`.

## Hard Invariant

- **Never weaken, bypass, or add an "allow override" flag to `isBlockedMediaPath()`.**
- If adding new media-sending MCP tools or UI actions, route every local path through `isBlockedMediaPath()` before reading or uploading.
- Keep `redactToken()` (`src/core/telegram-api.mjs#L7-L13`) applied to all outbound Telegram error strings so tokens never leak into logs or tool outputs.

- **Related:** [[ADR-001-event-driven-sidecar-and-hooks]], [[test-logic-duplication]]
