import { escapeHtml } from "../formatter.mjs";
import { appendEvent, createRouteId, loadConfig, loadState, updateConfig } from "../store.mjs";
import {
  buildInlineKeyboard,
  createForumTopic,
  editForumTopic,
  editMessageText,
  sendMessage,
} from "../telegram-api.mjs";

export function isGeneralThreadId(threadId) {
  return threadId == null || Number(threadId) === 1;
}

/**
 * Normalizes Telegram's message_thread_id for Forum Supergroups:
 * Telegram Bot API rejects message_thread_id=1 on sendMessage to #General;
 * omitting message_thread_id (null) delivers cleanly into #General.
 */
export function normalizeForumThreadId(msg) {
  const raw = msg?.message_thread_id != null ? Number(msg.message_thread_id) : null;
  if (raw == null) return null;
  if (msg?.chat?.is_forum && (raw === 1 || msg?.is_topic_message === false)) {
    return null;
  }
  return raw;
}

export function sanitizeTopicName(rawName, fallback = "Antigravity Chat") {
  const cleaned = String(rawName || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  const base = cleaned || fallback;
  return base.slice(0, 120);
}

export function buildTopicLink(chatId, threadId = 1, chatUsername = "") {
  const tid = threadId != null ? Number(threadId) : 1;
  if (chatUsername) {
    return `https://t.me/${String(chatUsername).replace(/^@/, "")}/${tid}`;
  }
  const idStr = String(chatId || "");
  if (idStr.startsWith("-100") && idStr.length > 4) {
    return `https://t.me/c/${idStr.slice(4)}/${tid}`;
  }
  return null;
}

export function extractGroupTitle(config, chatId, msg = null, route = null) {
  if (msg?.chat?.title) return String(msg.chat.title);
  const routes = Array.isArray(config?.routes) ? config.routes : [];
  const general = routes.find((r) => String(r.chatId) === String(chatId) && isGeneralThreadId(r.threadId));
  if (general?.label) {
    return general.label.replace(/\s*\/\s*#General$/i, "").trim();
  }
  if (route?.label && route.label.includes(" / ")) {
    return route.label.split(" / ")[0].trim();
  }
  return "";
}

export function extractTopicNameFromRoute(route) {
  const label = String(route?.label || "");
  const m = label.match(/\/\s*#?(.+)$/);
  if (m) return m[1].trim();
  return label.replace(/^#/, "").trim();
}

export function isForumSupergroup(config, msg, route = null) {
  if (msg?.chat?.is_forum === true || route?.isForum === true) return true;
  const chatType = msg?.chat?.type || route?.chatType || "";
  if (chatType !== "supergroup") return false;
  const chatId = String(msg?.chat?.id || route?.chatId || "");
  if (!chatId) return false;
  const routes = Array.isArray(config?.routes) ? config.routes : [];
  return routes.some((r) => String(r.chatId) === chatId && !isGeneralThreadId(r.threadId));
}

export function getForumContext(config, msg, route = null) {
  const chatId = String(msg?.chat?.id || route?.chatId || "");
  const threadId = msg ? normalizeForumThreadId(msg) : route?.threadId ?? null;
  const isForum = isForumSupergroup(config, msg, route);
  const enabled = isForum && config?.events?.forumTopicHub !== false;
  const isGeneral = isForum && isGeneralThreadId(threadId);
  const isSubTopic = isForum && !isGeneralThreadId(threadId);
  const chatUsername = msg?.chat?.username || route?.chatUsername || "";
  const groupTitle = extractGroupTitle(config, chatId, msg, route);
  const generalUrl = isForum ? buildTopicLink(chatId, 1, chatUsername) : null;

  return {
    isForum,
    enabled,
    isGeneral,
    isSubTopic,
    chatId,
    threadId,
    chatUsername,
    groupTitle,
    generalUrl,
  };
}

export function findExistingTopicRouteForConversation(config, chatId, conversationId) {
  if (!chatId || !conversationId) return null;
  const routes = Array.isArray(config?.routes) ? config.routes : [];
  return (
    routes.find(
      (r) =>
        String(r.chatId) === String(chatId) &&
        !isGeneralThreadId(r.threadId) &&
        r.conversationId === conversationId
    ) || null
  );
}

/**
 * Opens an existing Antigravity conversation as a dedicated 1:1 Forum Topic named after the chat.
 * If a topic in this supergroup is already bound to the conversation, reuses it instead of duplicating.
 */
export async function openConversationAsForumTopic(
  dataDir,
  config,
  { chatId, groupTitle = "", chatUsername = "", conversationId, title, model = "", voiceMode = "", projectId = "", projectName = "" }
) {
  const freshCfg = loadConfig(dataDir);
  const existing = findExistingTopicRouteForConversation(freshCfg, chatId, conversationId);
  if (existing) {
    const existingName = extractTopicNameFromRoute(existing) || sanitizeTopicName(title);
    return {
      ok: true,
      reused: true,
      route: existing,
      threadId: Number(existing.threadId),
      topicName: existingName,
      topicUrl: buildTopicLink(chatId, existing.threadId, chatUsername || existing.chatUsername),
    };
  }

  const topicName = sanitizeTopicName(title, `Chat ${String(conversationId || "").slice(0, 8)}`);
  const created = await createForumTopic(config.botToken, {
    chatId,
    name: topicName,
  });

  if (!created.ok || !created.result?.message_thread_id) {
    const rawErr = String(created.error || "createForumTopic failed");
    const needsRights = /right|admin|permission|forbidden|can_manage_topics|not enough/i.test(rawErr);
    return {
      ok: false,
      error: needsRights
        ? `Bot needs "Manage Topics" admin permission in this group (${rawErr}).`
        : rawErr,
    };
  }

  const newThreadId = Number(created.result.message_thread_id);
  const now = new Date().toISOString();
  const label = groupTitle ? `${groupTitle} / #${topicName}` : `#${topicName}`;
  const newRoute = {
    id: createRouteId(),
    label,
    chatId: String(chatId),
    threadId: newThreadId,
    chatType: "supergroup",
    chatUsername: chatUsername || "",
    isForum: true,
    mode: "interactive",
    conversationId,
    workspacePath: "",
    ...(projectId ? { projectId } : {}),
    ...(projectName ? { projectName } : {}),
    model: model || freshCfg.defaultModel || "inherit",
    ...(voiceMode ? { voiceMode } : {}),
    autoReply: true,
    liveProgress: freshCfg.events.liveProgress !== false,
    mentionOnly: false,
    createdAt: now,
    lastActivityAt: now,
  };

  updateConfig(dataDir, (cfg) => {
    cfg.routes.push(newRoute);
    return cfg;
  });

  const generalUrl = buildTopicLink(chatId, 1, chatUsername);
  const topicUrl = buildTopicLink(chatId, newThreadId, chatUsername);

  // Welcome message inside the freshly created topic so it appears immediately in the sidebar
  await sendMessage(config.botToken, {
    chatId,
    threadId: newThreadId,
    text:
      `🔗 <b>#${escapeHtml(topicName)}</b>\n` +
      `Locked 1:1 to Antigravity chat <code>${escapeHtml(conversationId.slice(0, 8))}</code>.\n` +
      `Write any message here to continue — use <b>#General</b> to open other chats.`,
    replyMarkup: buildInlineKeyboard([
      [
        { text: "🧠 Model", callback_data: "act:models" },
        { text: "🎙 Voice", callback_data: "act:voice" },
      ],
      ...(generalUrl ? [[{ text: "↗️ Open #General", url: generalUrl }]] : []),
    ]),
  });

  appendEvent(dataDir, {
    kind: "forum_topic_opened",
    direction: "out",
    chatId: String(chatId),
    threadId: newThreadId,
    routeId: newRoute.id,
    conversationId,
    summary: `Opened topic #${topicName} (${conversationId.slice(0, 8)})`,
    tokens: 0,
  });

  return {
    ok: true,
    reused: false,
    route: newRoute,
    threadId: newThreadId,
    topicName,
    topicUrl,
  };
}

/**
 * Spawns a brand-new Forum Topic for a fresh conversation triggered from #General
 * (via `/new <task>` or sending a direct prompt in #General).
 */
export async function createTopicRouteForNewChat(
  dataDir,
  config,
  { chatId, groupTitle = "", chatUsername = "", topicTitle, model = "", voiceMode = "", projectId = "", projectName = "" }
) {
  const freshCfg = loadConfig(dataDir);
  const topicName = sanitizeTopicName(topicTitle, "New Antigravity Chat");
  const created = await createForumTopic(config.botToken, {
    chatId,
    name: topicName,
  });

  if (!created.ok || !created.result?.message_thread_id) {
    const rawErr = String(created.error || "createForumTopic failed");
    const needsRights = /right|admin|permission|forbidden|can_manage_topics|not enough/i.test(rawErr);
    return {
      ok: false,
      error: needsRights
        ? `Bot needs "Manage Topics" admin permission in this group (${rawErr}).`
        : rawErr,
    };
  }

  const newThreadId = Number(created.result.message_thread_id);
  const now = new Date().toISOString();
  const label = groupTitle ? `${groupTitle} / #${topicName}` : `#${topicName}`;
  const newRoute = {
    id: createRouteId(),
    label,
    chatId: String(chatId),
    threadId: newThreadId,
    chatType: "supergroup",
    chatUsername: chatUsername || "",
    isForum: true,
    mode: "interactive",
    conversationId: null,
    workspacePath: "",
    ...(projectId ? { projectId } : {}),
    ...(projectName ? { projectName } : {}),
    model: model || freshCfg.defaultModel || "inherit",
    ...(voiceMode ? { voiceMode } : {}),
    autoReply: true,
    liveProgress: freshCfg.events.liveProgress !== false,
    mentionOnly: false,
    createdAt: now,
    lastActivityAt: now,
  };

  updateConfig(dataDir, (cfg) => {
    cfg.routes.push(newRoute);
    return cfg;
  });

  appendEvent(dataDir, {
    kind: "forum_topic_created",
    direction: "out",
    chatId: String(chatId),
    threadId: newThreadId,
    routeId: newRoute.id,
    summary: `Created new topic #${topicName}`,
    tokens: 0,
  });

  return {
    ok: true,
    route: newRoute,
    threadId: newThreadId,
    topicName,
    topicUrl: buildTopicLink(chatId, newThreadId, chatUsername),
  };
}

/**
 * Renames bound Forum Topics in `chatId` (all sub-topics, or one `targetThreadId`)
 * so each Telegram topic title matches its bound Antigravity conversation title.
 */
export async function syncForumTopicNames(
  dataDir,
  config,
  { chatId, groupTitle = "", sessions = [], targetThreadId = null }
) {
  const sessionById = new Map();
  for (const s of sessions) {
    if (s?.id && s?.title) sessionById.set(s.id, s);
  }
  const state = loadState(dataDir);
  for (const s of Object.values(state.sessions || {})) {
    if (s?.id && s?.title && !sessionById.has(s.id)) {
      sessionById.set(s.id, s);
    }
  }

  const freshCfg = loadConfig(dataDir);
  const targets = freshCfg.routes.filter(
    (r) =>
      String(r.chatId) === String(chatId) &&
      !isGeneralThreadId(r.threadId) &&
      Boolean(r.conversationId) &&
      (targetThreadId == null || Number(r.threadId) === Number(targetThreadId))
  );

  const renamed = [];
  const unchanged = [];
  const skipped = [];
  const errors = [];

  const resolvedGroup = groupTitle || extractGroupTitle(freshCfg, chatId);

  for (const r of targets) {
    const sess = sessionById.get(r.conversationId);
    if (!sess?.title) {
      skipped.push({ threadId: r.threadId, reason: "no_title" });
      continue;
    }
    const desiredName = sanitizeTopicName(sess.title);
    const currentName = extractTopicNameFromRoute(r);
    if (currentName === desiredName) {
      unchanged.push({ threadId: r.threadId, name: desiredName });
      continue;
    }

    const res = await editForumTopic(config.botToken, {
      chatId,
      threadId: r.threadId,
      name: desiredName,
    });
    if (res.ok) {
      const nextLabel = resolvedGroup ? `${resolvedGroup} / #${desiredName}` : `#${desiredName}`;
      updateConfig(dataDir, (cfg) => {
        const item = cfg.routes.find((x) => x.id === r.id);
        if (item) item.label = nextLabel;
        return cfg;
      });
      if (res.unchanged) {
        unchanged.push({ threadId: r.threadId, name: desiredName });
      } else {
        renamed.push({ threadId: r.threadId, from: currentName, to: desiredName });
      }
    } else {
      errors.push({ threadId: r.threadId, error: res.error || "editForumTopic failed" });
    }
  }

  return { ok: errors.length === 0, renamed, unchanged, skipped, errors };
}

/**
 * Replies when a user attempts to switch/create/leave chats inside a locked 1:1 sub-topic.
 */
export async function sendTopicLockedNotice(
  dataDir,
  token,
  { chatId, threadId, route, generalUrl = null, editMessageId = null, action = "switch" }
) {
  const state = loadState(dataDir);
  const convTitle = route?.conversationId
    ? state.sessions?.[route.conversationId]?.title || extractTopicNameFromRoute(route) || route.conversationId.slice(0, 8)
    : extractTopicNameFromRoute(route) || "this topic";

  const actionHint =
    action === "leave"
      ? "Use <code>/mute</code> to silence notifications here, or close/delete this topic in Telegram."
      : "Open existing chats or start new ones from <b>#General</b> — each chat opens in its own topic automatically.";

  const text =
    `🔒 <b>Topic Locked (1:1 Mode)</b>\n\n` +
    `This topic is pinned to <b>${escapeHtml(convTitle)}</b>` +
    `${route?.conversationId ? ` (<code>${escapeHtml(route.conversationId.slice(0, 8))}</code>)` : ""}.\n` +
    `Switching chats inside a sub-topic is disabled while <b>Forum Topic Hub</b> is active.\n\n` +
    `${actionHint}`;

  const rows = [];
  if (generalUrl) {
    rows.push([{ text: "↗️ Open #General", url: generalUrl }]);
  }
  rows.push([{ text: "⬅️ Topic Menu", callback_data: "act:menu" }]);
  const replyMarkup = buildInlineKeyboard(rows);

  if (editMessageId) {
    const edited = await editMessageText(token, { chatId, messageId: editMessageId, text, replyMarkup });
    if (edited.ok) return edited;
  }
  return sendMessage(token, { chatId, threadId, text, replyMarkup });
}
