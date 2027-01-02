---
title: Feature Requests Index
updated: 2026-12-26
tags:
  - features
  - index
---

# Feature Requests Index (`.agents/features/`)

Keep all feature specs **flat** directly inside `.agents/features/` as `FR-XXX-<kebab-slug>.md` (never create status subfolders — lifecycle lives in YAML frontmatter `status: pending | approved | done` and `tags: [...]`).

Use `.agents/features/FR-TEMPLATE.md` when drafting a new blueprint and update this table in the same change.

| ID | Title | Status | Tags | Target Release | File |
| --- | --- | --- | --- | --- | --- |
| `FR-001` | Modular Submodule Decomposition & Extensible Zero-Dependency SDK | `done` | `architecture`, `modularity`, `sdk` | `v2.5.0` | `.agents/features/FR-001-modular-architecture-and-sdk.md` |
| `FR-002` | Generative UI `<agent-embed>` Support (Inline PNG Cards + Sandboxed Mini App) | `done` | `feature`, `ui`, `hooks`, `mini-app`, `security` | `v2.6.0` | `.agents/features/FR-002-agent-embed-generative-ui.md` |
| `FR-003` | Forum Topic Hub Mode (`#General` Auto-Spawn Topics + 1:1 Locked Sub-Topics + Title Sync) | `done` | `feature`, `router`, `forum-topics`, `ux` | `v2.7.0` | `.agents/features/FR-003-forum-topic-hub.md` |
| `FR-004` | Antigravity Project Picker (`/projects`) & Project-Scoped Chat/Topic Creation | `done` | `feature`, `router`, `projects`, `forum-topics` | `v2.7.0` | `.agents/features/FR-004-project-picker-and-scoped-chats.md` |
