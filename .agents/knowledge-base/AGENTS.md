# `.agents/knowledge-base/` — Engineering Vault Guide

Lightweight Obsidian-compatible knowledge base for **Bridge for Telegram** (`antigravity-telegram-bridge`).

## Operating Principles

1. **Search-First:** Before designing a feature or debugging a failure, check `000-index/Home.md`, `ADR/`, and `gotchas/` to avoid repeating solved problems or violating architectural invariants.
2. **Write-Last:** Update or add KB notes **after** an implementation ships or a sharp runtime edge is verified in code/tests — never commit speculative guesses.
3. **`[[wikilinks]]` Discipline:** Cross-link related notes using Obsidian `[[File-Stem]]` wikilinks (e.g. `[[ADR-001-event-driven-sidecar-and-hooks]]`, `[[poller-lease-and-409-conflict]]`) and register every new note in `[[Home]]` (`000-index/Home.md`).
4. **Public-Repo Hygiene:** Use repo-relative code references (e.g. `src/core/agentapi.mjs#L83-L149`) and absolute dates (`YYYY-MM-DD`). Zero secrets, tokens, or personal absolute paths.

## ADR Status Lifecycle

Every document in `ADR/` must declare a `status` field in YAML frontmatter:

- `Proposed` — drafted for discussion; not yet implemented
- `Accepted` — active architectural decision reflected in `main`
- `Superseded` — replaced by a newer ADR (must link `superseded_by: "[[ADR-NNN-...]]"`)
- `Deprecated` — retired without direct replacement

## Folder Roles

- `000-index/Home.md` — Graph hub indexing all ADRs, gotchas, and feature notes.
- `ADR/` — `ADR-NNN-<kebab-slug>.md` architectural decision records (context, decision, trade-offs, consequences).
- `gotchas/` — `<kebab-slug>.md` verified sharp edges, platform quirks, and security invariants grounded in exact source lines.
- `feature-notes/` — Concise "what shipped" summaries written after completing an `FR-XXX` blueprint.
