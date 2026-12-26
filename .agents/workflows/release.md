# Workflow: Release (`vX.Y.Z` → Automated GitHub Release & Pages)

Follow this exact checklist when cutting a new version of **Bridge for Telegram**. Never push to `origin/main` or push a release tag without explicit user confirmation.

---

## 1. Pre-Flight Clean `main`

1. Ensure the primary checkout is on `main`, up to date with `origin/main`, and has no unintended untracked files (`git status -s`).
2. Confirm all target PRs/worktrees are merged and any completed FRs are marked `status: done` in `.agents/features/FR-000-INDEX.md`.

## 2. Synchronize Version Across All 3 Files (4 Sites)

Update `"X.Y.Z"` in lockstep:

1. `package.json` → `"version": "X.Y.Z"`
2. `plugin.json` → `"version": "X.Y.Z"`
3. `src/mcp-server.mjs`:
   - `buildSnapshot()` → `version: "X.Y.Z"`
   - `new McpServer({ name: "telegram-bridge", version: "X.Y.Z" })`

If user-facing features changed:
- Update `README.md`, `skills/telegram-bridge/SKILL.md` (end-user instructions only), and `docs/index.html` as needed.
- Update the release highlights template inside `.github/workflows/release.yml` so the automated GitHub Release notes reflect the new release accurately.

## 3. Build, Test & Strict Marketplace Validation Gate

Run from the repository root:

```bash
npm run check
```

Verify all three stages pass cleanly:
- `npm run build` regenerates `src/ui/generated-html.mjs` and `scripts/{mcp-server,sidecar-daemon,hook-runner}.mjs`.
- `npm test` passes 100% of unit & integration tests.
- `agy plugin validate --strict .` reports **0 errors and 0 warnings**.

Also verify:
- Bundle parity: `git diff --exit-code scripts/ src/ui/generated-html.mjs` after a fresh `npm run build` exits `0`.
- Public-repo hygiene: zero secrets, tokens, or personal absolute paths in tracked files.
- Clean commit history: zero AI attribution or co-author trailers.

## 4. Commit, CI-Green Check & Annotated Tag

1. Commit release changes (no AI attribution trailers):
   - `git commit -m "chore(release): prepare vX.Y.Z"` (or include in the final feature commit).
2. Push `main` (or merge via PR) and wait until `.github/workflows/validate.yml` is **green** on GitHub.
3. Create and push an annotated tag (never lightweight tags):
   ```bash
   git tag -a vX.Y.Z -m "vX.Y.Z — <concise summary>"
   git push origin main --follow-tags
   ```
4. Confirm `.github/workflows/release.yml` completes successfully and publishes `vX.Y.Z` as **Latest** on GitHub Releases, and GitHub Pages serves the updated `docs/`.

## 5. Local Live-Plugin Post-Check

Wait 3–5 seconds after `npm run build` on `main` and confirm `PLUGIN_DATA/state.json` shows the restarted live Sidecar (`daemon.status === "running"`, `daemon.lastError === null`).
