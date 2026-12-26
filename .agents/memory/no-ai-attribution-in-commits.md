---
name: no-ai-attribution-in-commits
description: Global commit, PR, and tag hygiene rule forbidding AI attribution trailers.
metadata:
  type: convention
---

# No AI Attribution Trailers in Git History

- **Recorded:** 2026-12-26
- **Rule:** Never append AI attribution lines, assistant credits, or co-author trailers to git commit messages, pull request bodies, or annotated tags in this repository.
- **Scope:** Applies to every contributor agent (Antigravity chats, subagents, `/swarm` workers, and Claude Code).
- **Check:** Before pushing or creating tags, inspect `git log -n 5` to confirm clean conventional commits (`feat(...)`, `fix(...)`, `docs(...)`, `chore(...)`).
