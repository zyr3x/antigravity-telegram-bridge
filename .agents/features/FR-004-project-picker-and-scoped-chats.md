---
id: FR-004
title: "Antigravity Project Picker (/projects) & Project-Scoped Chat/Topic Creation"
status: done
created: 2027-01-02
updated: 2027-01-02
tags:
  - feature
  - router
  - projects
  - forum-topics
---

# FR-004: Antigravity Project Picker (`/projects`) & Project-Scoped Chat Creation

## 1. Problem & Goal

- **User Problem:** New conversations started from Telegram (`/new` or sending a message in `#General` / DM) always landed in whatever default `ANTIGRAVITY_PROJECT_ID` the Sidecar inherited at startup — users could not see their Antigravity projects in Telegram, filter chats by project, or choose which project a new chat/topic should be created in.
- **Goal:** Discover Antigravity projects automatically (by joining `ConversationService/ListConversations` `metadata.projectId` with `SessionStart`-recorded `cwd` folder names), expose a zero-token paginated `/projects` picker (plus `📁 Project` button in `/menu` and `/chats`), filter `/chats` by project, and create new Antigravity conversations directly inside the selected `projectId` (via `ConversationService/CreateConversation` + `ANTIGRAVITY_PROJECT_ID` env fallback).
- **Non-Goals:** No undocumented host API probing, no polling CRONs, no breaking changes when no project is selected (`Auto (App Default)`).

## 2. Docs & Codebase Fact-Finding

- **Relevant Docs Checked:** `conversations/SKILL.md` (`ListConversations` `metadata.projectId` + `CreateConversation` `projectId`), `PROJECT_MAP.md`, `[[ADR-001-event-driven-sidecar-and-hooks]]`
- **Affected Files (verified):**
  - `src/core/agentapi.mjs` — accept explicit `projectId` in `createAntigravityConversation` (prefer `ConversationService/CreateConversation` when `projectId` is explicitly chosen + pass `ANTIGRAVITY_PROJECT_ID` to `runAgentApi`)
  - `src/hook-runner.mjs` — record `projectId` in `state.sessions[convId]` on `SessionStart`
  - `src/core/router/registry.mjs` — add `/projects` to `BOT_COMMANDS`
  - `src/core/router/forum.mjs` — propagate `projectId`/`projectName` onto auto-spawned topic routes
  - `src/core/router/menus.mjs` — preserve `projectId` in `getMergedSessions()`, add `getMergedProjects()` and paginated `sendProjectsPicker()`, project filter in `sendChatsPicker()`, and `📁 Project` button in `sendStatusMessage()`
  - `src/core/router/commands.mjs` — add `/projects` command and propagate `route.projectId` in `/new`
  - `src/core/router/callbacks.mjs` — add `act:projects`, `pjpg:*`, `pj:*`, `chpj:*` callbacks
  - `src/core/router/dispatch.mjs` — pass `projectId` to `createAntigravityConversation` & `#General` auto-spawn
  - `src/sdk/index.d.ts` & `skills/telegram-bridge/SKILL.md` — type `TelegramRoute.projectId`/`projectName` and document `/projects`
  - `tests/projects.test.mjs` (new) — isolated tests for project discovery, `/projects` picker, project-filtered `/chats`, and `projectId`-scoped creation (zero real conversations spawned)

## 3. End-User Acceptance Checklist (Mandatory)

- [x] **Journey 1 — Browse & Select Project (`/projects`):** Lists Antigravity projects with human folder names and chat counts; selecting a project pins `route.projectId`/`projectName` and offers 1-tap `📋 Chats in <project>` + `➕ New Chat in <project>` — **Code Path Verified:** `src/core/router/menus.mjs#L150-L240`, `src/core/router/commands.mjs#L228-L295`, `src/core/router/callbacks.mjs#L124-L202`
- [x] **Journey 2 — Create New Chat / Forum Topic Inside Chosen Project:** Sending a prompt or `/new <task>` in `#General` (or DM) after choosing a project creates the new Antigravity conversation directly inside that `projectId` — **Code Path Verified:** `src/core/agentapi.mjs#L202-L266`, `src/core/router/dispatch.mjs#L50-L60`, `src/core/router/dispatch.mjs#L371-L405`
- [x] **Journey 3 — Filter `/chats` by Project:** `chpj:<prefix>:<page>` shows only conversations from that project (with `📌` open topic links and `➕` spawn buttons in `#General`) + `🌐 All Projects` reset — **Code Path Verified:** `src/core/router/menus.mjs#L242-L355`, `src/core/router/callbacks.mjs#L204-L234`
- [x] **Strict Validation Gate:** `npm run check` exits `0` with `0` errors / `0` warnings.
