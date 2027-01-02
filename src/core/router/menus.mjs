import path from "node:path";
import { DEFAULT_ANTIGRAVITY_MODELS, listAntigravityConversations } from "../agentapi.mjs";
import { escapeHtml } from "../formatter.mjs";
import {
  createRouteId,
  findRouteForTelegram,
  loadConfig,
  loadState,
  resolveEffectiveVoiceMode,
  updateConfig,
  updateState,
} from "../store.mjs";
import { buildInlineKeyboard, editMessageText, sendMessage } from "../telegram-api.mjs";
import {
  buildTopicLink,
  findExistingTopicRouteForConversation,
  getForumContext,
  isGeneralThreadId,
  normalizeForumThreadId,
} from "./forum.mjs";

export const CHATS_PAGE_SIZE = 6;
export const MODELS_PAGE_SIZE = 8;

export const VOICE_MODE_LABELS = {
  auto: "🎤 Auto (Voice → Voice)",
  always: "🔊 Always Voice",
  only: "🗣 Voice Bubble Only",
  off: "🔇 Off (Text Only)",
};

// Conservative estimate of LLM tokens avoided per local command or hook delivery vs v1 polling
export const TOKENS_SAVED_LOCAL_CMD = 1800;
export const TOKENS_SAVED_HOOK_EVENT = 2200;

export function extractCommand(text) {
  if (!text || !text.startsWith("/")) return null;
  const match = text.match(/^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const arg = (match[2] || "").trim();
  return { cmd: match[1].toLowerCase(), arg, args: arg };
}

export function deriveRouteLabel(msg) {
  const chat = msg?.chat || {};
  const threadId = normalizeForumThreadId(msg);
  const topicName =
    msg?.reply_to_message?.forum_topic_created?.name ||
    msg?.forum_topic_created?.name ||
    null;
  if (topicName && threadId != null) {
    return chat.title ? `${chat.title} / #${topicName}` : `#${topicName}`;
  }
  if (threadId != null) {
    return chat.title
      ? `${chat.title} / Topic #${threadId}`
      : `Topic #${threadId}`;
  }
  if (chat.is_forum && chat.title) {
    return `${chat.title} / #General`;
  }
  if (chat.title) return chat.title;
  if (chat.username) return `DM @${chat.username}`;
  if (chat.first_name) return `DM ${chat.first_name}`;
  return `Chat ${chat.id}`;
}

export function ensureRoute(dataDir, msg) {
  const chatId = String(msg.chat.id);
  const threadId = normalizeForumThreadId(msg);
  const chatType = msg.chat.type || "private";
  const isForum = Boolean(msg.chat?.is_forum);
  const chatUsername = msg.chat?.username || "";

  let route = null;
  updateConfig(dataDir, (cfg) => {
    const existing = findRouteForTelegram(cfg, chatId, threadId);
    if (existing) {
      existing.lastActivityAt = new Date().toISOString();
      if (isForum) existing.isForum = true;
      if (chatUsername) existing.chatUsername = chatUsername;
      route = existing;
      return cfg;
    }
    route = {
      id: createRouteId(),
      label: deriveRouteLabel(msg),
      chatId,
      threadId,
      chatType,
      ...(chatUsername ? { chatUsername } : {}),
      ...(isForum ? { isForum: true } : {}),
      mode: "interactive",
      conversationId: null,
      workspacePath: "",
      model: cfg.defaultModel || "inherit",
      autoReply: true,
      liveProgress: cfg.events.liveProgress !== false,
      mentionOnly: false,
      createdAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
    };
    cfg.routes.push(route);
    return cfg;
  });
  return route;
}

export async function getMergedSessions(dataDir, maxLimit = 60) {
  const state = loadState(dataDir);
  const byId = new Map();

  for (const s of Object.values(state.sessions || {})) {
    if (!s?.id) continue;
    byId.set(s.id, {
      id: s.id,
      title: s.title || path.basename(s.cwd || "") || `Session ${s.id.slice(0, 8)}`,
      cwd: s.cwd || "",
      model: s.modelName || "",
      status: s.status || "idle",
      lastActiveAt: s.lastActiveAt || "",
    });
  }

  // Merge live Antigravity conversations when ConversationService is reachable
  const live = await listAntigravityConversations({ pageSize: maxLimit });
  for (const c of live) {
    const prev = byId.get(c.id) || {};
    byId.set(c.id, {
      id: c.id,
      title: c.title || prev.title || `Session ${c.id.slice(0, 8)}`,
      cwd: prev.cwd || "",
      model: prev.model || "",
      status: c.runState === "RUN_STATE_RUNNING" ? "running" : "idle",
      lastActiveAt: c.updateTime || prev.lastActiveAt || "",
    });
  }

  return Array.from(byId.values())
    .sort((a, b) => String(b.lastActiveAt).localeCompare(String(a.lastActiveAt)))
    .slice(0, maxLimit);
}

export async function deliverMenuScreen(token, { chatId, threadId, editMessageId = null, text, replyMarkup = null }) {
  if (editMessageId) {
    const edited = await editMessageText(token, {
      chatId,
      messageId: editMessageId,
      text,
      replyMarkup,
    });
    if (edited.ok) return edited;
  }
  return sendMessage(token, { chatId, threadId, text, replyMarkup });
}

export function recordLocalCommandStat(dataDir) {
  updateState(dataDir, (s) => {
    s.stats.localCommandsHandled += 1;
    s.stats.estimatedTokensSaved += TOKENS_SAVED_LOCAL_CMD;
    return s;
  });
}

export async function sendChatsPicker(dataDir, token, chatId, threadId, currentRoute, opts = {}) {
  const { page = 0, editMessageId = null, forum = null } = opts;
  const cfg = loadConfig(dataDir);
  const forumCtx = forum || getForumContext(cfg, null, currentRoute || { chatId, threadId });
  const isForumGeneralHub = Boolean(forumCtx.enabled && forumCtx.isGeneral);

  const sessions = await getMergedSessions(dataDir, 60);
  if (sessions.length === 0) {
    await deliverMenuScreen(token, {
      chatId,
      threadId,
      editMessageId,
      text: isForumGeneralHub
        ? "💬 No recent Antigravity conversations recorded yet.\nSend any message here in <b>#General</b> (or <code>/new My Task</code>) to auto-create a dedicated Forum Topic."
        : "💬 No recent Antigravity conversations recorded yet.\nSend any message to start a new one automatically, or run <code>/new My Task</code>.",
      replyMarkup: buildInlineKeyboard([
        [
          { text: isForumGeneralHub ? "➕ New Topic Chat" : "➕ New Session", callback_data: "act:new" },
          { text: "⬅️ Back", callback_data: "act:menu" },
        ],
      ]),
    });
    return;
  }

  const totalPages = Math.max(1, Math.ceil(sessions.length / CHATS_PAGE_SIZE));
  const safePage = Math.max(0, Math.min(totalPages - 1, Number(page) || 0));
  const start = safePage * CHATS_PAGE_SIZE;
  const slice = sessions.slice(start, start + CHATS_PAGE_SIZE);

  const lines = isForumGeneralHub
    ? [
        `<b>🏛 Open Chat as Forum Topic</b> <i>(${sessions.length} total · page ${safePage + 1}/${totalPages})</i>`,
        `<i>📌 Tap an open topic to jump in · ➕ Tap an unbound chat to spawn a topic named after it</i>`,
        "",
      ]
    : [
        `<b>📋 Antigravity Conversations</b> <i>(${sessions.length} total · page ${safePage + 1}/${totalPages})</i>`,
        "",
      ];
  const buttons = [];

  slice.forEach((s, offset) => {
    const num = start + offset + 1;
    if (isForumGeneralHub) {
      const existingTopic = findExistingTopicRouteForConversation(cfg, chatId, s.id);
      if (existingTopic) {
        const topicUrl = buildTopicLink(chatId, existingTopic.threadId, forumCtx.chatUsername || existingTopic.chatUsername);
        lines.push(`📌 <b>${num}.</b> ${escapeHtml(s.title)} <i>(Topic #${existingTopic.threadId})</i>`);
        buttons.push([
          topicUrl
            ? { text: `📌 ${num}. ${s.title.slice(0, 32)} ↗️`, url: topicUrl }
            : { text: `📌 ${num}. ${s.title.slice(0, 34)}`, callback_data: `sw:${s.id.slice(0, 36)}` },
        ]);
      } else {
        const icon = s.status === "running" ? "⚡" : "➕";
        lines.push(`${icon} <b>${num}.</b> ${escapeHtml(s.title)} <code>(${s.id.slice(0, 8)})</code>`);
        buttons.push([
          {
            text: `➕ ${num}. ${s.title.slice(0, 34)}`,
            callback_data: `sw:${s.id.slice(0, 36)}`,
          },
        ]);
      }
      return;
    }

    const active = currentRoute?.conversationId === s.id;
    const icon = active ? "👉" : s.status === "running" ? "⚡" : "💬";
    lines.push(`${icon} <b>${num}.</b> ${escapeHtml(s.title)} <code>(${s.id.slice(0, 8)})</code>`);
    buttons.push([
      {
        text: `${active ? "✓ " : ""}${num}. ${s.title.slice(0, 36)}`,
        callback_data: `sw:${s.id.slice(0, 36)}`,
      },
    ]);
  });

  if (totalPages > 1) {
    const navRow = [];
    if (safePage > 0) {
      navRow.push({ text: "◀ Prev", callback_data: `chpg:${safePage - 1}` });
    }
    navRow.push({ text: `📄 ${safePage + 1} / ${totalPages}`, callback_data: "act:noop" });
    if (safePage < totalPages - 1) {
      navRow.push({ text: "Next ▶", callback_data: `chpg:${safePage + 1}` });
    }
    buttons.push(navRow);
  }

  if (isForumGeneralHub) {
    buttons.push([
      { text: "🏷 Sync Topic Names", callback_data: "act:sync_topics" },
      { text: "⬅️ Back", callback_data: "act:menu" },
    ]);
  } else {
    buttons.push([
      { text: "➕ New Session", callback_data: "act:new" },
      { text: "⬅️ Back", callback_data: "act:menu" },
    ]);
  }

  await deliverMenuScreen(token, {
    chatId,
    threadId,
    editMessageId,
    text: lines.join("\n"),
    replyMarkup: buildInlineKeyboard(buttons),
  });
}

export async function sendModelsPicker(dataDir, config, chatId, threadId, route, opts = {}) {
  const { page = 0, editMessageId = null } = opts;
  const state = loadState(dataDir);
  const catalog =
    state.availableModels && state.availableModels.length > 1
      ? state.availableModels
      : DEFAULT_ANTIGRAVITY_MODELS;

  const totalPages = Math.max(1, Math.ceil(catalog.length / MODELS_PAGE_SIZE));
  const safePage = Math.max(0, Math.min(totalPages - 1, Number(page) || 0));
  const slice = catalog.slice(safePage * MODELS_PAGE_SIZE, (safePage + 1) * MODELS_PAGE_SIZE);
  const activeModel = route?.model || config.defaultModel || "inherit";
  const current = catalog.find((t) => t.value === activeModel);

  const rows = [];
  for (let i = 0; i < slice.length; i += 2) {
    rows.push(
      slice.slice(i, i + 2).map((t) => ({
        text: `${activeModel === t.value ? "✓ " : ""}${t.label}`,
        callback_data: `md:${t.value}`,
      }))
    );
  }

  if (totalPages > 1) {
    const navRow = [];
    if (safePage > 0) navRow.push({ text: "◀ Prev", callback_data: `mdpg:${safePage - 1}` });
    navRow.push({ text: `📄 ${safePage + 1} / ${totalPages}`, callback_data: "act:noop" });
    if (safePage < totalPages - 1) navRow.push({ text: "Next ▶", callback_data: `mdpg:${safePage + 1}` });
    rows.push(navRow);
  }

  rows.push([{ text: "⬅️ Back to Menu", callback_data: "act:menu" }]);

  await deliverMenuScreen(config.botToken, {
    chatId,
    threadId,
    editMessageId,
    text:
      `<b>🧠 AI Model Selection</b> <i>(page ${safePage + 1}/${totalPages})</i>\n\n` +
      `• <b>Chat:</b> ${escapeHtml(route?.label || chatId)}\n` +
      `• <b>Active:</b> <b>${escapeHtml(current?.label || activeModel)}</b>\n\n` +
      `Tap a model below or send <code>/model &lt;id&gt;</code>:`,
    replyMarkup: buildInlineKeyboard(rows),
  });
}

export async function sendVoiceSettingsPicker(dataDir, config, chatId, threadId, route, opts = {}) {
  const { editMessageId = null } = opts;
  const effective = resolveEffectiveVoiceMode(config, route);
  const routeOverride = route?.voiceMode && route.voiceMode !== "inherit" ? route.voiceMode : null;
  const globalMode = resolveEffectiveVoiceMode(config, null);

  const check = (val) => ((routeOverride || effective) === val ? "✓ " : "");

  const rows = [
    [
      { text: `${check("auto")}🎤 Auto (Voice → Voice)`, callback_data: "vc:auto" },
      { text: `${check("off")}🔇 Off — Text Only`, callback_data: "vc:off" },
    ],
    [
      { text: `${check("always")}🔊 Always Speak`, callback_data: "vc:always" },
      { text: `${check("only")}🗣 Voice Bubble Only`, callback_data: "vc:only" },
    ],
    [
      ...(routeOverride
        ? [{ text: `↩️ Global (${VOICE_MODE_LABELS[globalMode]})`, callback_data: "vc:inherit" }]
        : []),
      { text: "⬅️ Back to Menu", callback_data: "act:menu" },
    ],
  ];

  const text = [
    `<b>🎙 Voice &amp; Audio Replies</b>`,
    ``,
    `• <b>Chat:</b> ${escapeHtml(route?.label || chatId)}`,
    `• <b>Active Mode:</b> <b>${escapeHtml(VOICE_MODE_LABELS[effective] || effective)}</b>${routeOverride ? " <i>(chat override)</i>" : " <i>(global default)</i>"}`,
    `• <b>Incoming Voice:</b> ${config.events.acceptIncomingVoice !== false ? "🟢 Enabled (.ogg Opus)" : "🔇 Disabled"}`,
    ``,
    `<b>Modes:</b>`,
    `• <b>Auto:</b> replies with voice only when you send a voice message`,
    `• <b>Off (Text Only):</b> never sends synthesized voice replies`,
    `• <b>Always:</b> speaks every assistant reply alongside text`,
    `• <b>Voice Only:</b> sends a playable voice bubble with a compact caption`,
  ].join("\n");

  await deliverMenuScreen(config.botToken, {
    chatId,
    threadId,
    editMessageId,
    text,
    replyMarkup: buildInlineKeyboard(rows),
  });
}

export async function sendStatusMessage(dataDir, config, chatId, threadId, route, opts = {}) {
  const { editMessageId = null, forum = null } = opts;
  const state = loadState(dataDir);
  const forumCtx = forum || getForumContext(config, null, route || { chatId, threadId });
  const botTag = config.botInfo?.username ? `@${config.botInfo.username}` : "configured";
  const bound = route?.conversationId
    ? `<code>${route.conversationId.slice(0, 8)}</code> (${escapeHtml(
        state.sessions?.[route.conversationId]?.title || "bound"
      )})`
    : forumCtx.enabled && forumCtx.isGeneral
      ? "<i>🏛 Topic Hub — opens each chat in its own topic</i>"
      : "<i>auto (new on next message)</i>";
  const voiceMode = resolveEffectiveVoiceMode(config, route);
  const voiceShort =
    voiceMode === "off" ? "🔇 Off" : voiceMode === "always" ? "🔊 Always" : voiceMode === "only" ? "🗣 Only" : "🎤 Auto";

  const topicCount = forumCtx.isForum
    ? (config.routes || []).filter(
        (r) => String(r.chatId) === String(chatId) && !isGeneralThreadId(r.threadId) && r.conversationId
      ).length
    : 0;

  const forumLine = forumCtx.enabled
    ? forumCtx.isGeneral
      ? `• <b>Forum Hub:</b> 🏛 Active · <b>${topicCount}</b> bound topic(s) · 1 Topic = 1 Chat`
      : `• <b>Topic Lock:</b> 🔒 Locked 1:1 <i>(open/switch chats from #General)</i>`
    : forumCtx.isForum
      ? `• <b>Forum Hub:</b> 🔓 Disabled <i>(free chat switching enabled)</i>`
      : null;

  const text = [
    `<b>🔗 Bridge for Telegram</b>`,
    ``,
    `• <b>Bot:</b> ${escapeHtml(botTag)}`,
    `• <b>Route:</b> ${escapeHtml(route?.label || chatId)} (${route?.autoReply ? "🟢 active" : "⏸ muted"})`,
    `• <b>Conversation:</b> ${bound}`,
    ...(forumLine ? [forumLine] : []),
    `• <b>Model:</b> <code>${escapeHtml(route?.model || config.defaultModel || "inherit")}</code>`,
    `• <b>Voice Replies:</b> ${escapeHtml(VOICE_MODE_LABELS[voiceMode] || voiceMode)}`,
    `• <b>Events:</b> Auto-reply ${config.events.autoReplyOnStop ? "✅" : "⬜"} · Progress ${config.events.liveProgress ? "✅" : "⬜"} · Smart UI ${config.events.smartActionButtons !== false ? "✅" : "⬜"}`,
    `• <b>0-token cmds:</b> ${state.stats.localCommandsHandled} · <b>Saved:</b> ~${state.stats.estimatedTokensSaved.toLocaleString()} tok`,
  ].join("\n");

  let rows;
  if (forumCtx.enabled && forumCtx.isSubTopic) {
    // Locked 1:1 sub-topic menu: no chat switching or /new inside sub-topics
    rows = [
      [
        { text: "🧠 Model", callback_data: "act:models" },
        { text: `🎙 Voice: ${voiceShort}`, callback_data: "act:voice" },
      ],
      [
        { text: route?.autoReply ? "🔇 Mute Topic" : "🔊 Unmute Topic", callback_data: route?.autoReply ? "act:pause" : "act:resume" },
        ...(route?.conversationId ? [{ text: "🏷 Sync Name", callback_data: "act:rename_topic" }] : []),
      ],
      ...(forumCtx.generalUrl ? [[{ text: "↗️ Open #General", url: forumCtx.generalUrl }]] : []),
    ];
  } else if (forumCtx.enabled && forumCtx.isGeneral) {
    // #General Forum Hub menu
    rows = [
      [
        { text: "📋 Open Chat as Topic", callback_data: "act:chats" },
        { text: "🏷 Sync Topic Names", callback_data: "act:sync_topics" },
      ],
      [
        { text: "🧠 Model", callback_data: "act:models" },
        { text: `🎙 Voice: ${voiceShort}`, callback_data: "act:voice" },
      ],
      [
        { text: "➕ New Topic Chat", callback_data: "act:new" },
        { text: "🔓 Disable Topic Lock", callback_data: "act:hub_toggle" },
      ],
    ];
  } else {
    rows = [
      [
        { text: "📋 Chats", callback_data: "act:chats" },
        { text: "🧠 Model", callback_data: "act:models" },
      ],
      [
        { text: `🎙 Voice: ${voiceShort}`, callback_data: "act:voice" },
        { text: route?.autoReply ? "🔇 Mute Chat" : "🔊 Unmute Chat", callback_data: route?.autoReply ? "act:pause" : "act:resume" },
      ],
      [
        { text: "➕ New Session", callback_data: "act:new" },
        ...(route?.conversationId ? [{ text: "🚪 Leave Chat", callback_data: "act:leave" }] : []),
      ],
      ...(forumCtx.isForum && forumCtx.isGeneral
        ? [[{ text: "🔒 Enable Forum Topic Hub", callback_data: "act:hub_toggle" }]]
        : []),
    ];
  }

  await deliverMenuScreen(config.botToken, {
    chatId,
    threadId,
    editMessageId,
    text,
    replyMarkup: buildInlineKeyboard(rows),
  });
}
