---
title: "FR-004 Shipped: Antigravity Project Picker (/projects) & Project-Scoped Chat Creation"
updated: 2027-01-02
tags:
  - feature-note
  - router
  - projects
  - forum-topics
---

# FR-004: Antigravity Project Picker (`/projects`) & Project-Scoped Creation

- **Spec:** `.agents/features/FR-004-project-picker-and-scoped-chats.md`
- **What Shipped:**
  - `src/core/router/menus.mjs`: Added `getMergedProjects()` (joins `ConversationService/ListConversations` `metadata.projectId` with `SessionStart` `cwd` folder names), paginated `sendProjectsPicker()`, project filtering in `sendChatsPicker()` (`chpj:<prefix>:<page>`), and active project display + `📁 Projects` button in `sendStatusMessage()`.
  - `src/core/agentapi.mjs`: Updated `createAntigravityConversation()` so explicit `projectId` routes directly through `ConversationService/CreateConversation` (or `env.ANTIGRAVITY_PROJECT_ID` in `agentapi`) into the exact chosen project.
  - `src/core/router/{commands,callbacks,dispatch,forum,registry}.mjs` & `src/hook-runner.mjs`: Added `/projects`, `act:projects`, `pjpg:*`, `pj:*`, `chpj:*`; persisted `projectId` on `SessionStart` and propagated `route.projectId`/`projectName` into `/new` and `#General` auto-spawned Forum Topics.
- **Related:** [[FR-003-forum-topic-hub]], [[ADR-001-event-driven-sidecar-and-hooks]]
