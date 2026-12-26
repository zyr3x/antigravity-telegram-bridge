---
description: Single index and strict write protocol for shared project memory under .agents/memory/.
trigger: always_on
---

# Project Memory Index (`.agents/memory/`)

This file is the **only** index for `.agents/memory/`. Every durable project fact lives here so all Antigravity chats, subagents, `/swarm` workers, and Claude Code sessions share identical ground truth.

## Indexed Memory Entries

| Memory File | Type | Summary |
| --- | --- | --- |
| `.agents/memory/no-ai-attribution-in-commits.md` | `convention` | Never include AI attribution or co-author trailers in commits, PRs, or tags. |
| `.agents/memory/plugin-vs-workspace-isolation.md` | `architecture` | Keep all dev-harness rules/skills inside `.agents/` and `.claude/` (`CLAUDE.md -> .agents/AGENTS.md`) — never root `AGENTS.md`, `rules/`, or root `skills/`. |
| `.agents/memory/committed-bundles-rebase-rule.md` | `workflow` | Never hand-edit or hand-merge `scripts/*.mjs` or `src/ui/generated-html.mjs`; regenerate via `npm run build`. |
| `.agents/memory/live-sidecar-worktree-safety.md` | `operations` | Keep primary symlinked checkout on clean `main`; run parallel/feature work in isolated `git worktree`s. |
| `.agents/memory/version-sync-three-files.md` | `release` | Bump version across `package.json`, `plugin.json`, and `src/mcp-server.mjs` (both snapshot & `McpServer`) before tagging. |
| `.agents/memory/agents-claude-symlink-sync.md` | `tooling` | Keep `.agents/` + `AGENTS.md` as single source of truth; sync `.claude/*` and `CLAUDE.md` via `agents-symlink-sync`. |

## Strict Write Protocol

1. **One atomic fact per file:** Create `.agents/memory/<kebab-slug>.md` with YAML frontmatter (`name`, `description`, `metadata.type`).
2. **Public-repo safe:** Use **repo-relative paths only** (or `~/` for standard home locations) and **absolute dates (`YYYY-MM-DD`)**. Never write tokens, API keys, user home absolute paths, or private-project names.
3. **Never duplicate private memory:** Never store shared project memory in tool-private user directories.
4. **Update this index in the same change:** Any newly added or removed memory file must be reflected in the table above.
5. **Distinguish Memory vs. Knowledge Base:** Put short immutable project invariants/rules in `.agents/memory/`; put multi-paragraph architecture rationale, trade-offs, and debugging deep dives in `.agents/knowledge-base/ADR/` or `.agents/knowledge-base/gotchas/`.
