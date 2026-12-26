---
description: Version synchronization, strict marketplace validation, commit discipline, and automated release rules.
trigger: always_on
---

# Release & Marketplace Discipline

## Mandatory 3-File Version Sync

Before cutting any release `vX.Y.Z`, update the exact version string in **all 3 files (4 sites)**:

1. `package.json` → `"version": "X.Y.Z"`
2. `plugin.json` → `"version": "X.Y.Z"`
3. `src/mcp-server.mjs` → `SERVER_VERSION = "X.Y.Z"` (feeds **both** `createSnapshotController` / `buildSnapshot().version` **and** `new McpServer({ name: "telegram-bridge", version })`)

Then run `npm run build` so `scripts/mcp-server.mjs` embeds the updated version.

## Pre-Release Quality Gate

1. **Zero-Error / Zero-Warning Check:** `npm run check` (`npm run build && npm test && agy plugin validate --strict .`) must pass with **0 errors and 0 warnings**.
2. **Committed Bundles Match Source:** `git diff --exit-code scripts/ src/ui/generated-html.mjs` must exit `0` after `npm run build` (matching `.github/workflows/validate.yml`).
3. **Public-Repo Hygiene Audit:** Verify no bot tokens, API keys, personal absolute paths, or private-project strings exist in tracked files.
4. **Marketplace Manifest Compliance:** Keep `plugin.json` `name` (`telegram-bridge`) and `displayName` (`Bridge for Telegram`) trademark-safe (no `Antigravity` / `Plugin` / `MCP` prefix or suffix), and keep `skills/telegram-bridge/SKILL.md` end-user-only.

## Git & Tagging Rules

- **Zero AI Attribution:** Never add AI attribution lines or co-author trailers to commit messages, PR descriptions, or annotated tags.
- **CI-Green Gate:** Confirm `.github/workflows/validate.yml` is green on `main` before pushing a release tag.
- **Annotated Tags Trigger Auto-Release:** Pushing `git tag -a vX.Y.Z -m "..." && git push origin main --follow-tags` triggers `.github/workflows/release.yml`, which runs `npm ci && npm test` and publishes the `--latest` GitHub Release automatically. Update release highlight notes in `.github/workflows/release.yml` when shipping major capabilities.
- **Ask Before Push/Tag:** Never push to `origin/main` or publish a release tag unless explicitly instructed by the user.
