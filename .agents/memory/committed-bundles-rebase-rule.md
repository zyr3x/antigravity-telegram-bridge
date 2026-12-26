---
name: committed-bundles-rebase-rule
description: Never hand-edit or hand-merge esbuild outputs; always rebuild via npm run build.
metadata:
  type: workflow
---

# Committed Minified Bundles & Rebase Rule

- **Recorded:** 2026-12-26
- **Generated Artifacts:** `scripts/mcp-server.mjs`, `scripts/sidecar-daemon.mjs`, `scripts/hook-runner.mjs`, and `src/ui/generated-html.mjs` are built by `scripts/build.mjs` and committed to Git so end users can run the plugin with `0` runtime `npm install`.
- **CI Enforcement:** `.github/workflows/validate.yml` runs `npm run build` followed by `git diff --exit-code scripts/ src/ui/generated-html.mjs`.
- **Conflict & Parallelism Rule:** Never hand-edit generated files and never manually resolve merge conflicts inside them. Parallel workers edit source files only; one integrator rebases/merges source changes and regenerates bundles via `npm run build && npm run check`.
