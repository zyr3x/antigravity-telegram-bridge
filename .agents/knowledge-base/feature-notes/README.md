---
title: Shipped Feature Notes
updated: 2026-12-26
tags:
  - feature-notes
  - index
---

# Feature Notes (`feature-notes/`)

Concise post-ship records written after completing an `FR-XXX` blueprint (Step 6 of `.agents/workflows/feature-kickoff.md`).

## Naming & Template

Save each note as `FR-XXX-<slug>.md` and link it in [[Home]] (`000-index/Home.md`):

- **FR & Release:** `FR-XXX` · `vX.Y.Z` · `YYYY-MM-DD`
- **What Shipped:** 3–5 bullet summary of user-visible behavior
- **Key Files Changed:** repo-relative paths + line anchors
- **Gotchas / Follow-Ups:** links to any new `[[gotchas/...]]` or `[[ADR/...]]` entries

## Baseline Reference

- **v2.0.0 → v2.4.0 Baseline (2026-12-26):** Event-driven Sidecar + Hooks ([[ADR-001-event-driven-sidecar-and-hooks]]), zero-server Mini App views `telegram_ui` ([[ADR-002-zero-server-mini-app-hash-views]]), bidirectional `.ogg` Opus voice & TTS, in-place paginated `/menu`/`/chats`/`/model`/`/voice`, rich media hardening (`video_note`, albums, stickers, locations), flagship interactive landing page (`docs/index.html`), and automated GitHub Releases (`.github/workflows/release.yml`).
