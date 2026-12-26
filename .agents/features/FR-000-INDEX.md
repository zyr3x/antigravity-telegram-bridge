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
