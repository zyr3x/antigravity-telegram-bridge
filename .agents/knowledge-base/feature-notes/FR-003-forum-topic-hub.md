---
title: "FR-003 Shipped: Forum Topic Hub Mode (#General Launcher + 1:1 Locked Sub-Topics)"
updated: 2027-01-02
tags:
  - feature-note
  - router
  - forum-topics
  - ux
---

# FR-003: Forum Topic Hub Mode

- **Spec:** `.agents/features/FR-003-forum-topic-hub.md`
- **What Shipped:**
  - `src/core/router/forum.mjs`: Forum supergroup detection (`is_forum` or sub-topic routes), `normalizeForumThreadId()` (`message_thread_id=1` / `is_topic_message=false` → `null` so Telegram Bot API never errors on `#General`), `buildTopicLink()` (`t.me/c/<id>/<threadId>`), `openConversationAsForumTopic()` (auto-spawns topic named identically to the bound chat, or reuses existing topic), `createTopicRouteForNewChat()`, `syncForumTopicNames()` (`editForumTopic`), and `sendTopicLockedNotice()`.
  - `src/core/telegram-api.mjs`: Added `editForumTopic()` with `TOPIC_NOT_MODIFIED` idempotency.
  - `src/core/router/{menus,commands,callbacks,dispatch,registry}.mjs`: `#General` `/chats` shows `📌` direct jump URLs for open topics and `➕` spawn callbacks for unbound chats; `/new` and direct prompts in `#General` auto-spawn dedicated topics; sub-topics strictly lock 1:1 (blocking `/chats`, `/new`, `/switch`, `/leave`, and callbacks with 1-tap `↗️ Open #General`); added `/sync_topics`, `act:sync_topics`, `act:rename_topic`, `act:hub_toggle`.
  - `src/core/store.mjs`, `src/ui/views/events.mjs`, `src/sdk/index.d.ts`: Added `events.forumTopicHub` (default `true`) toggle in Dashboard → Events.
- **Related:** [[ADR-001-event-driven-sidecar-and-hooks]], [[ADR-005-modular-submodules-and-public-sdk]]
