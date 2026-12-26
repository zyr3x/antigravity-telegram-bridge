# Workflow: Feature Kickoff (6-Step Multi-Agent Protocol)

Use this workflow for any new feature, architectural change, or multi-file enhancement in `antigravity-telegram-bridge`.

---

## Step 1 — Fact-Finding (`PROJECT_MAP.md` + Knowledge Base)

1. Read `PROJECT_MAP.md` to locate exact owning modules and entrypoints.
2. Search `.agents/knowledge-base/000-index/Home.md`, `ADR/`, and `gotchas/` for existing invariants (especially `agentapi`, poller lock, `isBlockedMediaPath`, `MAX_WEBAPP_URL_LEN`, and zero-idle-token constraints).
3. Inspect the actual source lines in `src/` before forming any assumptions.

## Step 2 — Grill (3–5 Clarifying Questions)

Before writing a blueprint, ask **3–5 sharp, high-leverage clarifying questions** (only when genuinely ambiguous — skip already-answered details):

- Scope boundaries & non-goals (e.g., DM vs. Group/Forum Topics, mobile vs. Dashboard UI)
- Token/privacy impact (0-token local handler vs. MCP tool vs. hook)
- Schema/migration compatibility (`config.json` / `state.json` defaults)
- Edge cases & error UX (offline, `>20 MB`, unauthorized sender, rate limits)

## Step 3 — Draft FR Spec & End-User Acceptance Checklist

1. Create `.agents/features/FR-XXX-<kebab-slug>.md` from `.agents/features/FR-TEMPLATE.md` (`status: pending`, flat folder — never subfolders).
2. Register the FR in `.agents/features/FR-000-INDEX.md`.
3. Include a concrete **End-User Acceptance Checklist** covering happy paths, error paths, security, and zero-idle-token discipline, plus explicit non-overlapping parallel file-ownership slices.

## Step 4 — Approval Gate

Present the concise `## 📋 PLAN:` summary and link to `FR-XXX-<slug>.md`. Wait for user approval, then flip YAML frontmatter `status: pending` → `status: approved` before editing production code.

## Step 5 — Parallel Worktree / Sub-Agent Execution & Code Reconcile

1. Keep the primary symlinked checkout on clean `main` (see `.agents/rules/worktree-and-live-plugin.md`).
2. Create an isolated `git worktree` (`feature/<slug>`) or branch workspaces for concurrent workers (2–5 agents max).
3. Give each worker a self-contained brief with exact repo-relative file paths and non-overlapping write scope. Workers edit **source files & tests only** — never `scripts/*.mjs` or `src/ui/generated-html.mjs`.
4. Add real-behavior tests under `tests/*.test.mjs` (never duplicate logic — see `.agents/knowledge-base/gotchas/test-logic-duplication.md`).
5. **Mandatory Code Reconcile:** Open the actual modified code paths and verify every single item in the FR's **End-User Acceptance Checklist** line-by-line (recording exact `file#Lstart-Lend` anchors). Never check off an item by assumption.

## Step 6 — Single-Integrator Build, Validation, Merge & KB Feature-Note

1. One integrator merges/rebases all slices and runs:
   - `npm run build`
   - `npm run check` (`build` + `test` + `agy plugin validate --strict .` → `0` errors, `0` warnings)
   - `git diff --exit-code scripts/ src/ui/generated-html.mjs` (after `npm run build`)
2. Public-repo hygiene check: confirm zero tokens, zero personal absolute paths, zero AI attribution trailers.
3. Update `FR-XXX-<slug>.md` (`status: done`) and `.agents/features/FR-000-INDEX.md`.
4. Add a concise post-ship note under `.agents/knowledge-base/feature-notes/FR-XXX-<slug>.md` (and any newly discovered ADRs/gotchas), linking them in `.agents/knowledge-base/000-index/Home.md`.
5. Merge to `main` (and verify live Sidecar auto-reload if running locally). Do **not** push or tag until the user confirms.
