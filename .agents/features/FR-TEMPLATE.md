---
id: FR-XXX
title: "<Short Imperative Feature Title>"
status: pending
created: YYYY-MM-DD
updated: YYYY-MM-DD
tags:
  - feature
---

# FR-XXX: `<Feature Title>`

## 1. Problem & Goal

- **User Problem:** What concrete pain or gap does this solve for Bridge for Telegram users?
- **Goal:** Observable outcome in 1–2 sentences.
- **Non-Goals:** Explicitly list what is out of scope to prevent creep.

## 2. Docs & Codebase Fact-Finding

- **Relevant ADRs / Gotchas Checked:** `[[ADR-...]]`, `[[gotchas/...]]`
- **Affected Files (verified):**
  - `src/...` — exact responsibility
  - `tests/...` — real behavior assertions to add
  - `docs/...` or `skills/telegram-bridge/SKILL.md` — end-user docs impact (if any)

## 3. Proposed Design & Parallel Slices

Break work into non-overlapping file-ownership slices (max 2–5 workers; never assign `scripts/*.mjs` or `src/ui/generated-html.mjs` to workers):

- **Slice A:** `<files>` — `<deliverable>`
- **Slice B:** `<files>` — `<deliverable>`
- **Integrator Step:** Merge slices, run `npm run build && npm run check`.

## 4. End-User Acceptance Checklist (Mandatory)

Define every end-user journey explicitly (what + why). **Before opening a PR or merging, reconcile every single checkbox item-by-item against the actual code path in `src/` — NEVER mark an item feasible or done without opening and verifying the executing code.**

- [ ] **Journey 1 — `<Name>`:** `<What the user does and sees>` — **Why:** `<value/safety guarantee>` — **Code Path Verified:** `<file#Lstart-Lend>`
- [ ] **Journey 2 — `<Name>`:** `<Edge case / error handling>` — **Why:** `<no silent failure or token waste>` — **Code Path Verified:** `<file#Lstart-Lend>`
- [ ] **Zero-Idle-Token & Security Check:** No polling CRONs, no weakened `isBlockedMediaPath()`/`redactToken()`, no private paths/tokens — **Code Path Verified:** `<file#Lstart-Lend>`
- [ ] **Strict Validation Gate:** `npm run check` (`build` + `test` + `agy plugin validate --strict .`) exits `0` with `0` warnings.

## 5. Risks & Rollback

- **Live Sidecar / Breaking Risk:** Does this change `config.json`/`state.json` schema (`deepMergeConfig`/`deepMergeState` backwards-compatible)?
- **Rollback Plan:** Revert merge commit on `main` and run `npm run build` so Sidecar auto-reloads cleanly.
