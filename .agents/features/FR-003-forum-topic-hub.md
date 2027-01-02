---
id: FR-003
title: "Forum Topic Hub Mode (#General Auto-Spawn Topics + 1:1 Locked Sub-Topics + Title Sync)"
status: done
created: 2027-01-02
updated: 2027-01-02
tags:
  - feature
  - router
  - forum-topics
  - ux
---

# FR-003: Forum Topic Hub Mode (`#General` Launcher + 1:1 Locked Sub-Topics)

## 1. Problem & Goal

- **User Problem:** In a Telegram Forum Supergroup, users previously had to manually create a Topic, switch into it, and run `/chats` to bind an Antigravity conversation — and running `/chats` or `/new` inside an existing sub-topic could accidentally overwrite its bound conversation, mixing unrelated chats under a mismatched topic title.
- **Goal:** Turn `#General` of any Forum Supergroup into a zero-token **Topic Hub** where picking a conversation in `/chats`, running `/new [title]`, or sending a new prompt automatically spawns a dedicated Forum Topic **named identically to the bound Antigravity chat** (or jumps straight to an already-open topic), while **locking sub-topics strictly 1:1** so chats cannot be switched inside sub-topics — plus 1-tap `/sync_topics` (`editForumTopic`) to rename existing topics to match their bound chat titles.
- **Non-Goals:** Do not alter Private DM or non-Forum group chat switching; do not introduce polling CRONs or extra LLM tokens; keep a 1-tap toggle (`events.forumTopicHub`, default `true`) to opt out if desired.

## 2. Docs & Codebase Fact-Finding

- **Relevant ADRs / Gotchas Checked:** `[[ADR-001-event-driven-sidecar-and-hooks]]`, `[[ADR-005-modular-submodules-and-public-sdk]]`, `[[test-logic-duplication]]`
- **Affected Files (verified):**
  - `src/core/router/forum.mjs` (new) — Forum detection (`#General` vs sub-topic, `threadId === 1` normalization), `buildTopicLink()`, `sanitizeTopicName()`, `openConversationAsForumTopic()`, `syncForumTopicNames()`, `sendTopicLockedNotice()`
  - `src/core/telegram-api.mjs` — add `editForumTopic()` (handling `TOPIC_NOT_MODIFIED`)
  - `src/core/store.mjs` — add `events.forumTopicHub: true` default
  - `src/core/router.mjs` — normalize `#General` `threadId` (`1` → `null` for Telegram Bot API safety)
  - `src/core/router/menus.mjs` — persist `isForum`/`chatUsername`, render `#General` Topic Hub `/chats` & `/menu` (direct `url` jump for open topics, `➕` spawn for unbound) and locked 1:1 sub-topic `/menu`
  - `src/core/router/commands.mjs` — enforce sub-topic 1:1 lock on `/chats`, `/join`, `/switch`, `/new`, `/leave`; `#General` `/new`, `/switch`, `/sync_topics`
  - `src/core/router/callbacks.mjs` — enforce sub-topic lock on `act:chats`/`chpg:*`/`sw:*`/`act:new`/`act:leave`; `#General` `sw:*` auto-spawns topic named after chat; add `act:sync_topics`, `act:rename_topic`, `act:hub_toggle`
  - `src/core/router/dispatch.mjs` — auto-spawn a new Topic when sending a fresh prompt directly in `#General` (when `forumTopicHub` is enabled and `mode === "interactive"`)
  - `src/core/router/registry.mjs` — add `sync_topics` to `BOT_COMMANDS`
  - `src/ui/views/events.mjs` & `src/sdk/index.d.ts` — expose `events.forumTopicHub` toggle in Dashboard → Events and TS types
  - `skills/telegram-bridge/SKILL.md` — document Forum Topic Hub workflow
  - `tests/forum-hub.test.mjs` (new) — real-behavior tests for `#General` auto-spawn, reuse of existing topic, sub-topic 1:1 lock, `#General` message-to-topic launch, `/sync_topics` rename, DM regression check

## 3. End-User Acceptance Checklist (Mandatory)

- [x] **Journey 1 — Open Chat from `#General` as Topic Named After Chat:** Picking an unbound chat in `#General` `/chats` calls `createForumTopic` with the exact Antigravity chat title, creates a 1:1 route, welcomes inside the new topic, and posts a jump link in `#General`; picking an already-open chat jumps straight to its existing topic without duplicates — **Why:** Zero manual topic setup & clean 1:1 naming — **Code Path Verified:** `src/core/router/forum.mjs#L112-L202`, `src/core/router/menus.mjs#L196-L234`, `src/core/router/callbacks.mjs#L305-L351`
- [x] **Journey 2 — Auto-Spawn Topic on `/new` or Direct Prompt in `#General`:** Sending `/new <task>` or a plain message in `#General` spawns a dedicated topic named after the task, creates a fresh conversation bound to that topic, and delivers progress + reply inside the new topic — **Why:** Keeps `#General` clean as a launcher hub — **Code Path Verified:** `src/core/router/forum.mjs#L208-L270`, `src/core/router/commands.mjs#L422-L466`, `src/core/router/dispatch.mjs#L369-L410`
- [x] **Journey 3 — Sub-Topic 1:1 Lock:** Inside any sub-topic (`threadId != null && threadId !== 1`), `/chats`, `/join`, `/switch`, `/new`, `/leave`, and corresponding callbacks cannot switch or detach the bound chat; displays a clear lock notice with a 1-tap `↗️ Open #General` button — **Why:** Prevents accidentally mixing conversations inside a topic — **Code Path Verified:** `src/core/router/commands.mjs#L228-L421`, `src/core/router/callbacks.mjs#L123-L304`, `src/core/router/menus.mjs#L379-L392`
- [x] **Journey 4 — Sync Existing Topic Names (`/sync_topics` / `🏷 Sync Name`):** Renames bound Telegram sub-topics via `editForumTopic` to match their bound Antigravity conversation titles and updates `route.label` — **Why:** Keeps Telegram sidebar titles aligned with Antigravity chat names — **Code Path Verified:** `src/core/router/forum.mjs#L276-L343`, `src/core/telegram-api.mjs#L224-L236`
- [x] **Zero-Idle-Token & Non-Regression Check:** Private DMs and non-Forum groups continue to switch chats normally; `0` idle tokens; `npm run check` passes with `0` errors / `0` warnings — **Code Path Verified:** `tests/forum-hub.test.mjs#L1-L340`, `tests/core.test.mjs`
