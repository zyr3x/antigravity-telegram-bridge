---
name: agents-claude-symlink-sync
description: Keep .agents/ and AGENTS.md as single source of truth; link .claude/ and CLAUDE.md via relative symlinks.
metadata:
  type: tooling
---

# `.agents/` ↔ `.claude/` Symlink Sync

- **Recorded:** 2026-12-26
- **Source of Truth:** `.agents/AGENTS.md` and `.agents/{rules,skills,workflows}` are authoritative (root `AGENTS.md` is intentionally omitted because `agy plugin validate --strict .` warns on root `AGENTS.md` in `plugin.json` repos).
- **Symlinks:** Created with `bash ~/.claude/skills/agents-symlink-sync/scripts/link.sh` (plus `ln -s .agents/AGENTS.md CLAUDE.md`, which `link.sh` preserves) using relative symlinks (git mode `120000`):
  - `CLAUDE.md -> .agents/AGENTS.md`
  - `.claude/rules -> ../.agents/rules`
  - `.claude/skills -> ../.agents/skills`
  - `.claude/commands -> ../.agents/workflows`
- **Skill Naming Requirement:** Every `.agents/skills/<slug>/SKILL.md` must declare `name: <slug>` in lowercase kebab-case matching its directory name so both Antigravity and Claude Code resolve it.
- **Strict Validator Check:** If `agy plugin validate --strict .` ever warns on `.claude/` or `CLAUDE.md`, keep them local-only via `.gitignore` and re-run `link.sh` after clone; otherwise commit relative symlinks cleanly.
