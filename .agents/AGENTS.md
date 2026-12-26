# `.agents/` — Workspace Multi-Agent Harness

This directory is the **single source of truth** for workspace-only developer rules, shared memory, architectural knowledge, feature specs, workflows, and internal dev skills.

- **Entry Point:** Start with `.agents/rules/00-workspace-entrypoint.md` (always loaded in Antigravity and Claude Code) and `PROJECT_MAP.md`.
- **Isolation:** `.agents/` is loaded only inside this workspace — never shipped into end-user plugin installs (unlike root `skills/telegram-bridge/`, `hooks.json`, `mcp_config.json`, and `sidecars/`). Never create a root `AGENTS.md` or root `rules/` directory, as `agy plugin validate --strict .` flags root `AGENTS.md` and plugin-root `rules/` leaks into end-user installs.
- **Cross-Tool Sync:** `.claude/{rules,skills,commands}` symlink into `../.agents/{rules,skills,workflows}` and `CLAUDE.md` symlinks to `.agents/AGENTS.md`. Always edit files under `.agents/` — never duplicate them into `.claude/`.

## Directory Layout

| Path | Role | Update Cadence |
| --- | --- | --- |
| `.agents/rules/` | Always-loaded workspace entry point & guardrails (memory index, core lessons, worktree safety, release gate) | Rarely — keep lean & high-signal |
| `.agents/memory/` | One atomic reusable project fact per `<kebab-slug>.md`, indexed exclusively by `.agents/rules/00-project-memory.md` | Whenever a durable project fact is discovered |
| `.agents/knowledge-base/` | Obsidian-compatible vault (`000-index/Home.md`, `ADR/`, `gotchas/`, `feature-notes/`) using `[[wikilinks]]` | Search first; write after shipping or resolving non-obvious bugs |
| `.agents/features/` | Flat folder of `FR-XXX-<slug>.md` blueprints + `FR-000-INDEX.md` + `FR-TEMPLATE.md` | Before implementing any multi-file or user-facing feature |
| `.agents/workflows/` | Repeatable step-by-step runbooks (`feature-kickoff.md`, `release.md`) | When engineering process evolves |
| `.agents/skills/` | Workspace-internal developer skills (e.g., `plugin-dev-cycle/SKILL.md`) | On-demand dev/debug procedures only |
