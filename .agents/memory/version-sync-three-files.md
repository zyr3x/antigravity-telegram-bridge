---
name: version-sync-three-files
description: Release version must stay synchronized across package.json, plugin.json, and src/mcp-server.mjs.
metadata:
  type: release
---

# 3-File Version Sync Before Tagging

- **Recorded:** 2026-12-26
- **Files to update in lockstep:**
  1. `package.json` (`"version"`)
  2. `plugin.json` (`"version"`)
  3. `src/mcp-server.mjs` — **two** places: `buildSnapshot()` (`version` field) and `new McpServer({ name: "telegram-bridge", version })`
- **Follow-up:** Run `npm run build` immediately after updating so `scripts/mcp-server.mjs` carries the new version, then run `npm run check` before committing and tagging `vX.Y.Z`.
