import path from "node:path";
import {
  DEFAULT_ANTIGRAVITY_MODELS,
  createAntigravityConversation,
  listAntigravityConversations,
  sendToAntigravityConversation,
} from "./agentapi.mjs";
import { escapeHtml } from "./formatter.mjs";
import { getDataPaths } from "./paths.mjs";
import {
  MAX_WEBAPP_URL_LEN,
  buildDeckKeyboard,
  buildViewerUrl,
  collectWorkspaceGitDiff,
  decodeCompactFormSubmission,
  renderWidgetTelegramPreview,
} from "./smart-ui.mjs";
import {
  appendEvent,
  createRouteId,
  findRouteForTelegram,
  isAdminUser,
  isPairingValid,
  loadConfig,
  loadState,
  recordFailedPairingAttempt,
  updateConfig,
  updateState,
} from "./store.mjs";
import {
  answerCallbackQuery,
  buildInlineKeyboard,
  downloadAttachment,
  editMessageText,
  sendBufferDocument,
  sendChatAction,
  sendMessage,
  setMyCommands,
} from "./telegram-api.mjs";

export const BOT_COMMANDS = [
  { command: "chats", description: "Join or switch Antigravity conversation" },
  { command: "join", description: "Join an active Antigravity conversation" },
  { command: "leave", description: "Unsubscribe & detach from current conversation" },
  { command: "new", description: "Start a new conversation (/new [title])" },
  { command: "status", description: "Bridge status, active route & token savings" },
  { command: "model", description: "Switch model tier for this chat/topic" },
  { command: "bind", description: "Register this chat or forum topic as a route" },
  { command: "mute", description: "Mute auto-replies without leaving" },
  { command: "unmute", description: "Unmute auto-replies" },
  { command: "help", description: "Show commands" },
];

// Conservative estimate of LLM tokens avoided per local command or hook delivery vs v1 polling
const TOKENS_SAVED_LOCAL_CMD = 1800;
const TOKENS_SAVED_HOOK_EVENT = 2200;

function extractCommand(text) {
  if (!text || !text.startsWith("/")) return null;
  const match = text.match(/^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  return { cmd: match[1].toLowerCase(), arg: (match[2] || "").trim() };
}

function deriveRouteLabel(msg) {
  const chat = msg?.chat || {};
  const topicName =
    msg?.reply_to_message?.forum_topic_created?.name ||
    msg?.forum_topic_created?.name ||
    null;
  if (topicName) {
    return chat.title ? `${chat.title} / #${topicName}` : `#${topicName}`;
  }
  if (msg?.message_thread_id) {
    return chat.title
      ? `${chat.title} / Topic #${msg.message_thread_id}`
      : `Topic #${msg.message_thread_id}`;
  }
  if (chat.title) return chat.title;
  if (chat.username) return `DM @${chat.username}`;
  if (chat.first_name) return `DM ${chat.first_name}`;
  return `Chat ${chat.id}`;
}

function ensureRoute(dataDir, msg) {
  const chatId = String(msg.chat.id);
  const threadId = msg.message_thread_id != null ? Number(msg.message_thread_id) : null;
  const chatType = msg.chat.type || "private";

  let route = null;
  updateConfig(dataDir, (cfg) => {
    const existing = findRouteForTelegram(cfg, chatId, threadId);
    if (existing) {
      existing.lastActivityAt = new Date().toISOString();
      route = existing;
      return cfg;
    }
    route = {
      id: createRouteId(),
      label: deriveRouteLabel(msg),
      chatId,
      threadId,
      chatType,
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

async function getMergedSessions(dataDir) {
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
  const live = await listAntigravityConversations({ pageSize: 15 });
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
    .slice(0, 12);
}

function recordLocalCommandStat(dataDir) {
  updateState(dataDir, (s) => {
    s.stats.localCommandsHandled += 1;
    s.stats.estimatedTokensSaved += TOKENS_SAVED_LOCAL_CMD;
    return s;
  });
}

async function handlePairing(dataDir, config, msg, candidateCode) {
  // Reject bots or anonymous senders from pairing
  if (!msg.from?.id || msg.from.is_bot) {
    return { handled: false, ignored: "bot_or_anonymous" };
  }
  const state = loadState(dataDir);
  if (!isPairingValid(state.pairing, candidateCode)) {
    const locked = recordFailedPairingAttempt(dataDir);
    if (locked) {
      appendEvent(dataDir, {
        kind: "pairing_locked_out",
        direction: "sys",
        chatId: String(msg.chat.id),
        summary: "Pairing code invalidated after 5 failed attempts",
        tokens: 0,
      });
    }
    await sendMessage(config.botToken, {
      chatId: msg.chat.id,
      threadId: msg.message_thread_id,
      text: "⚠️ Pairing code is invalid or expired. Generate a fresh link in the <b>Bridge for Telegram</b> dashboard.",
    });
    return { handled: true, paired: false, locked };
  }

  const from = msg.from || {};
  const userId = String(from.id || msg.chat.id);
  const chatId = String(msg.chat.id);
  const threadId = msg.message_thread_id != null ? Number(msg.message_thread_id) : null;

  updateConfig(dataDir, (cfg) => {
    if (!cfg.admins.some((a) => String(a.id) === userId)) {
      cfg.admins.push({
        id: userId,
        chatId,
        username: from.username || "",
        firstName: from.first_name || "Admin",
        addedAt: new Date().toISOString(),
      });
    }
    if (!findRouteForTelegram(cfg, chatId, threadId)) {
      cfg.routes.push({
        id: createRouteId(),
        label: deriveRouteLabel(msg),
        chatId,
        threadId,
        chatType: msg.chat.type || "private",
        mode: "interactive",
        conversationId: null,
        workspacePath: "",
        model: cfg.defaultModel || "inherit",
        autoReply: true,
        liveProgress: cfg.events.liveProgress !== false,
        createdAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
      });
    }
    return cfg;
  });

  updateState(dataDir, (s) => {
    s.pairing = null;
    s.stats.localCommandsHandled += 1;
    return s;
  });

  // Register clean native Telegram slash commands menu
  await setMyCommands(config.botToken, BOT_COMMANDS);

  const kb = buildInlineKeyboard([
    [
      { text: "📋 Active Chats", callback_data: "act:chats" },
      { text: "📊 Status", callback_data: "act:status" },
    ],
    [{ text: "➕ New Session", callback_data: "act:new" }],
  ]);

  await sendMessage(config.botToken, {
    chatId,
    threadId,
    text:
      `✅ <b>Paired with Antigravity!</b>\n\n` +
      `Welcome, <b>${escapeHtml(from.first_name || "Admin")}</b> (<code>${escapeHtml(userId)}</code>).\n` +
      `Send any message here — it routes directly to your agent with <b>0 idle tokens</b>.\n\n` +
      `Use <code>/chats</code> to switch conversations, <code>/new</code> for a fresh session, or add this bot to a <b>Forum Group</b> for 1-topic-per-project routing.`,
    replyMarkup: kb,
  });

  appendEvent(dataDir, {
    kind: "pairing_completed",
    direction: "in",
    chatId,
    summary: `Paired admin ${from.username ? `@${from.username}` : userId}`,
    tokens: 0,
  });

  return { handled: true, paired: true };
}

async function sendChatsPicker(dataDir, token, chatId, threadId, currentRoute) {
  const sessions = await getMergedSessions(dataDir);
  if (sessions.length === 0) {
    await sendMessage(token, {
      chatId,
      threadId,
      text: "💬 No recent Antigravity conversations recorded yet.\nSend any message to start a new one automatically, or run <code>/new My Task</code>.",
    });
    return;
  }

  const lines = ["<b>📋 Antigravity Conversations</b>", ""];
  const buttons = [];

  sessions.slice(0, 8).forEach((s, idx) => {
    const active = currentRoute?.conversationId === s.id;
    const icon = active ? "👉" : s.status === "running" ? "⚡" : "💬";
    lines.push(`${icon} <b>${idx + 1}.</b> ${escapeHtml(s.title)} <code>(${s.id.slice(0, 8)})</code>`);
    buttons.push([
      {
        text: `${active ? "✓ " : ""}${idx + 1}. ${s.title.slice(0, 36)}`,
        callback_data: `sw:${s.id.slice(0, 36)}`,
      },
    ]);
  });

  buttons.push([{ text: "➕ Start Fresh Conversation", callback_data: "act:new" }]);

  await sendMessage(token, {
    chatId,
    threadId,
    text: lines.join("\n"),
    replyMarkup: buildInlineKeyboard(buttons),
  });
}

async function sendStatusMessage(dataDir, config, chatId, threadId, route) {
  const state = loadState(dataDir);
  const botTag = config.botInfo?.username ? `@${config.botInfo.username}` : "configured";
  const bound = route?.conversationId
    ? `<code>${route.conversationId.slice(0, 8)}</code> (${escapeHtml(
        state.sessions?.[route.conversationId]?.title || "bound"
      )})`
    : "<i>auto (new on next message)</i>";

  const text = [
    `<b>🔗 Bridge for Telegram v2.1</b>`,
    ``,
    `• <b>Bot:</b> ${escapeHtml(botTag)}`,
    `• <b>Route:</b> ${escapeHtml(route?.label || chatId)} (${route?.autoReply ? "🟢 active" : "⏸ paused"})`,
    `• <b>Conversation:</b> ${bound}`,
    `• <b>Model:</b> <code>${escapeHtml(route?.model || config.defaultModel || "inherit")}</code>`,
    `• <b>Total Routes:</b> ${config.routes.length}`,
    `• <b>Events:</b> Auto-reply ${config.events.autoReplyOnStop ? "✅" : "⬜"} · Progress ${config.events.liveProgress ? "✅" : "⬜"} · Errors ${config.events.errorAlerts ? "✅" : "⬜"}`,
    `• <b>Local 0-token cmds:</b> ${state.stats.localCommandsHandled} · <b>Hook replies:</b> ${state.stats.hookDeliveries}`,
    `• <b>Est. tokens saved:</b> ~${state.stats.estimatedTokensSaved.toLocaleString()}`,
  ].join("\n");

  const kb = buildInlineKeyboard([
    [
      { text: "📋 Join / Switch", callback_data: "act:chats" },
      route?.conversationId
        ? { text: "🚪 Leave Chat", callback_data: "act:leave" }
        : { text: "➕ New Session", callback_data: "act:new" },
    ],
    [
      { text: route?.autoReply ? "🔇 Mute" : "🔊 Unmute", callback_data: route?.autoReply ? "act:pause" : "act:resume" },
      ...(route?.conversationId ? [{ text: "➕ New Session", callback_data: "act:new" }] : []),
    ],
  ]);

  await sendMessage(config.botToken, { chatId, threadId, text, replyMarkup: kb });
}

async function handleLocalCommand(dataDir, config, msg, route, parsed) {
  const chatId = String(msg.chat.id);
  const threadId = msg.message_thread_id != null ? Number(msg.message_thread_id) : null;
  const { cmd, arg } = parsed;

  if (cmd === "ping") {
    recordLocalCommandStat(dataDir);
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: "🏓 <b>Pong!</b> Event-driven bridge online · <code>0 tokens</code>",
    });
    return true;
  }

  if (cmd === "help" || (cmd === "start" && !arg)) {
    recordLocalCommandStat(dataDir);
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: [
        "<b>🔗 Bridge for Telegram Commands</b> <i>(0 LLM tokens)</i>",
        "",
        "• <code>/chats</code> or <code>/join</code> — pick &amp; join an Antigravity conversation",
        "• <code>/leave</code> — detach &amp; unsubscribe from the current conversation",
        "• <code>/new [title]</code> — start a fresh conversation",
        "• <code>/model [id]</code> — pick Antigravity model (Neon, Carbon, Helium, Hydrogen, Orchestrator)",
        "• <code>/bind [label]</code> — register this chat or topic as a route",
        "• <code>/mute</code> / <code>/unmute</code> — temporarily mute auto-replies",
        "• <code>/status</code> — show active route, hooks &amp; token savings",
        "• <b>Tip:</b> Reply to any bot message to route directly to that conversation!",
      ].join("\n"),
      replyMarkup: buildInlineKeyboard([
        [
          { text: "📋 Chats", callback_data: "act:chats" },
          { text: "📊 Status", callback_data: "act:status" },
        ],
      ]),
    });
    return true;
  }

  if (cmd === "status") {
    recordLocalCommandStat(dataDir);
    await sendStatusMessage(dataDir, config, chatId, threadId, route);
    return true;
  }

  if (cmd === "chats" || cmd === "sessions" || cmd === "join") {
    recordLocalCommandStat(dataDir);
    await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route);
    return true;
  }

  if (cmd === "leave" || cmd === "detach" || cmd === "unsubscribe") {
    recordLocalCommandStat(dataDir);
    const prevId = route.conversationId;
    updateConfig(dataDir, (cfg) => {
      const target = cfg.routes.find((r) => r.id === route.id);
      if (target) {
        target.conversationId = null;
        target.autoReply = false;
      }
      return cfg;
    });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: prevId
        ? `🚪 <b>Left conversation</b> <code>${escapeHtml(prevId.slice(0, 8))}</code>. You won't receive updates from it anymore.\nTap below to join another conversation or start a fresh one.`
        : "🚪 This chat is detached (not subscribed to any conversation).",
      replyMarkup: buildInlineKeyboard([
        [
          { text: "📋 Join a Chat", callback_data: "act:chats" },
          { text: "➕ New Session", callback_data: "act:new" },
        ],
      ]),
    });
    return true;
  }

  if (cmd === "bind") {
    recordLocalCommandStat(dataDir);
    const newLabel = arg || route.label;
    updateConfig(dataDir, (cfg) => {
      const target = cfg.routes.find((r) => r.id === route.id);
      if (target) target.label = newLabel;
      return cfg;
    });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: `🔗 Bound <b>${escapeHtml(newLabel)}</b> (chat <code>${escapeHtml(chatId)}</code>${threadId ? ` / topic <code>${threadId}</code>` : ""}).`,
    });
    return true;
  }

  if (cmd === "pause" || cmd === "resume" || cmd === "mute" || cmd === "unmute") {
    recordLocalCommandStat(dataDir);
    const active = cmd === "resume" || cmd === "unmute";
    updateConfig(dataDir, (cfg) => {
      const target = cfg.routes.find((r) => r.id === route.id);
      if (target) target.autoReply = active;
      return cfg;
    });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: active
        ? "🔊 Auto-replies <b>enabled</b> for this chat."
        : "🔇 Auto-replies <b>muted</b> for this chat. Send <code>/unmute</code> anytime.",
      replyMarkup: buildInlineKeyboard([
        [{ text: active ? "🔇 Mute" : "🔊 Unmute", callback_data: active ? "act:pause" : "act:resume" }],
      ]),
    });
    return true;
  }

  if (cmd === "model") {
    recordLocalCommandStat(dataDir);
    const state = loadState(dataDir);
    const catalog =
      state.availableModels && state.availableModels.length > 1
        ? state.availableModels
        : DEFAULT_ANTIGRAVITY_MODELS;

    if (arg) {
      const exact = catalog.find(
        (m) => m.value.toLowerCase() === arg.toLowerCase() || m.label.toLowerCase() === arg.toLowerCase()
      );
      if (exact) {
        updateConfig(dataDir, (cfg) => {
          const target = cfg.routes.find((r) => r.id === route.id);
          if (target) target.model = exact.value;
          return cfg;
        });
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text: `🧠 Model for <b>${escapeHtml(route.label)}</b> set to <b>${escapeHtml(exact.label)}</b>.`,
        });
        return true;
      }
    }

    // Curate top quick-pick buttons (Auto, Orchestrators, flagship High/XHigh variants) so keyboard stays compact
    const preferred = [
      "inherit",
      "gemini-pro-orchestrator-neon",
      "gemini-pro-orchestrator",
      "gemini-4-neon-high",
      "gemini-4-neon-xhigh",
      "gemini-4-carbon-high",
      "gemini-helium-high",
      "gemini-4-hydrogen-high",
    ];
    const picks = [];
    for (const id of preferred) {
      const found = catalog.find((m) => m.value === id);
      if (found) picks.push(found);
    }
    for (const m of catalog) {
      if (picks.length >= 10) break;
      if (!picks.some((p) => p.value === m.value)) picks.push(m);
    }

    const rows = [];
    for (let i = 0; i < picks.length; i += 2) {
      rows.push(
        picks.slice(i, i + 2).map((t) => ({
          text: `${(route.model || "inherit") === t.value ? "✓ " : ""}${t.label}`,
          callback_data: `md:${t.value}`,
        }))
      );
    }

    const current = catalog.find((t) => t.value === (route.model || "inherit"));
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text:
        `🧠 Current model for <b>${escapeHtml(route.label)}</b>: <b>${escapeHtml(
          current?.label || route.model || "Auto (App Default)"
        )}</b>\n` + `Pick a model (or send <code>/model &lt;model-id&gt;</code>):`,
      replyMarkup: buildInlineKeyboard(rows),
    });
    return true;
  }

  if (cmd === "switch") {
    recordLocalCommandStat(dataDir);
    const sessions = await getMergedSessions(dataDir);
    let target = null;
    if (/^\d+$/.test(arg)) {
      target = sessions[Number(arg) - 1] || null;
    } else if (arg) {
      target = sessions.find((s) => s.id.startsWith(arg)) || null;
    }
    if (!target) {
      await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route);
      return true;
    }
    updateConfig(dataDir, (cfg) => {
      const r = cfg.routes.find((item) => item.id === route.id);
      if (r) {
        r.conversationId = target.id;
        r.autoReply = true;
      }
      return cfg;
    });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: `👉 Switched to <b>${escapeHtml(target.title)}</b> (<code>${target.id.slice(0, 8)}</code>).`,
    });
    return true;
  }

  if (cmd === "new") {
    recordLocalCommandStat(dataDir);
    // Detach current conversation; if inline prompt provided, fall through to create immediately
    updateConfig(dataDir, (cfg) => {
      const r = cfg.routes.find((item) => item.id === route.id);
      if (r) r.conversationId = null;
      return cfg;
    });
    if (!arg) {
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        text: "✨ Detached from previous conversation. Your next message here will start a <b>new Antigravity conversation</b>.",
      });
      return true;
    }
    // Start immediately with arg as prompt/title
    await dispatchPromptToAgent(dataDir, loadConfig(dataDir), { ...route, conversationId: null }, msg, arg, {
      customTitle: arg.slice(0, 60),
    });
    return true;
  }

  return false;
}

async function handleCallbackQuery(dataDir, config, cbq) {
  const fromId = String(cbq.from?.id || "");
  if (!isAdminUser(config, fromId)) {
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Unauthorized" });
    return { handled: true };
  }

  const msg = cbq.message || {};
  const chatId = String(msg.chat?.id || fromId);
  const threadId = msg.message_thread_id != null ? Number(msg.message_thread_id) : null;
  const route = msg.chat ? ensureRoute(dataDir, msg) : findRouteForTelegram(config, chatId, threadId);
  const data = String(cbq.data || "");

  if (data === "act:chats") {
    recordLocalCommandStat(dataDir);
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Loading chats..." });
    await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route);
    return { handled: true };
  }

  if (data === "act:status") {
    recordLocalCommandStat(dataDir);
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    await sendStatusMessage(dataDir, loadConfig(dataDir), chatId, threadId, route);
    return { handled: true };
  }

  if (data === "act:leave") {
    recordLocalCommandStat(dataDir);
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.conversationId = null;
          r.autoReply = false;
        }
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: "Left conversation",
    });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: "🚪 <b>Left conversation.</b> Tap below whenever you want to join a chat or start a new one.",
      replyMarkup: buildInlineKeyboard([
        [
          { text: "📋 Join a Chat", callback_data: "act:chats" },
          { text: "➕ New Session", callback_data: "act:new" },
        ],
      ]),
    });
    return { handled: true };
  }

  if (data === "act:new") {
    recordLocalCommandStat(dataDir);
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.conversationId = null;
          r.autoReply = true;
        }
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: "Next message starts a new conversation",
    });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: "✨ Ready — send your next message to start a <b>new Antigravity conversation</b>.",
    });
    return { handled: true };
  }

  if (data === "act:pause" || data === "act:resume") {
    recordLocalCommandStat(dataDir);
    const active = data === "act:resume";
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) r.autoReply = active;
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: active ? "Auto-replies resumed" : "Auto-replies paused",
    });
    return { handled: true };
  }

  if (data.startsWith("sw:")) {
    recordLocalCommandStat(dataDir);
    const targetPrefix = data.slice(3);
    const sessions = await getMergedSessions(dataDir);
    const match = sessions.find((s) => s.id.startsWith(targetPrefix));
    if (match && route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.conversationId = match.id;
          r.autoReply = true;
        }
        return cfg;
      });
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: `Switched to ${match.title.slice(0, 32)}`,
      });
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        text: `👉 Active conversation: <b>${escapeHtml(match.title)}</b> (<code>${match.id.slice(0, 8)}</code>)`,
      });
    } else {
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Conversation not found" });
    }
    return { handled: true };
  }

  if (data.startsWith("md:")) {
    recordLocalCommandStat(dataDir);
    const model = data.slice(3);
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) r.model = model;
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: `Model: ${model}` });
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: `🧠 Model set to <code>${escapeHtml(model)}</code>.`,
    });
    return { handled: true };
  }

  // Smart UI deck & zero-token interactive reply callbacks: sui:<op>:<deckId>[:<arg>]
  if (data.startsWith("sui:")) {
    const [, op, deckId, extra] = data.split(":");
    const deck = loadState(dataDir).decks?.[deckId];
    if (!deck) {
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Card expired" });
      return { handled: true };
    }

    if (op === "noop") {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: `Page (total ${deck.pages?.length || 1}) — use ◀ / ▶ to flip`,
      });
      return { handled: true };
    }

    if (op === "pg") {
      recordLocalCommandStat(dataDir);
      const pageIdx = Math.max(0, Math.min((deck.pages?.length || 1) - 1, Number(extra) || 0));
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: `Page ${pageIdx + 1} / ${deck.pages.length}`,
      });
      if (msg.message_id) {
        await editMessageText(config.botToken, {
          chatId,
          messageId: msg.message_id,
          text: deck.pages[pageIdx],
          replyMarkup: buildDeckKeyboard(deck, pageIdx),
        });
      }
      return { handled: true };
    }

    if (op === "dl") {
      recordLocalCommandStat(dataDir);
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Sending .md file…" });
      await sendBufferDocument(config.botToken, {
        chatId,
        threadId,
        buffer: Buffer.from(deck.rawMarkdown || "", "utf8"),
        fileName: `response_${deck.id}.md`,
        mimeType: "text/markdown;charset=utf-8",
        caption: `📄 Full response (<code>${escapeHtml(deck.conversationId?.slice(0, 8) || "session")}</code>)`,
      });
      return { handled: true };
    }

    if (op === "diff") {
      recordLocalCommandStat(dataDir);
      const diffData = collectWorkspaceGitDiff(deck.cwd);
      if (!diffData || diffData.files.length === 0) {
        await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "No git diff found" });
        return { handled: true };
      }
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Opening interactive diff…" });
      const spec = {
        kind: "diff",
        title: diffData.label,
        summary: `${diffData.files.length} file(s) changed`,
        data: { files: diffData.files },
      };
      const viewerUrl = buildViewerUrl(spec);
      const isPrivateDm = !String(chatId).startsWith("-") && threadId == null;
      if (viewerUrl.length <= MAX_WEBAPP_URL_LEN) {
        const btn = isPrivateDm
          ? { text: "✨ Open Interactive Diff", web_app: { url: viewerUrl } }
          : { text: "✨ Open Interactive Diff", url: viewerUrl };
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text: renderWidgetTelegramPreview(spec),
          replyMarkup: buildInlineKeyboard([[btn]]),
        });
      } else {
        await sendBufferDocument(config.botToken, {
          chatId,
          threadId,
          buffer: Buffer.from(diffData.patch, "utf8"),
          fileName: `changes_${deck.id}.diff`,
          caption: renderWidgetTelegramPreview(spec),
        });
      }
      return { handled: true };
    }

    if (op === "plan_ok") {
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Approved — proceeding!" });
      const targetRoute = route || {
        id: createRouteId(),
        label: `Chat ${chatId}`,
        chatId,
        threadId,
        mode: "interactive",
        conversationId: deck.conversationId,
        model: config.defaultModel || "inherit",
        autoReply: true,
        liveProgress: config.events.liveProgress !== false,
      };
      await dispatchPromptToAgent(
        dataDir,
        config,
        { ...targetRoute, conversationId: deck.conversationId || targetRoute.conversationId },
        msg,
        "Proceed with the plan."
      );
      return { handled: true };
    }

    if (op === "plan_rev") {
      recordLocalCommandStat(dataDir);
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Reply with your changes",
      });
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        replyToMessageId: msg.message_id || null,
        text: "✏️ Reply to this message with what you want adjusted in the plan.",
      });
      return { handled: true };
    }

    if (op === "opt") {
      const opt = deck.smart?.options?.[Number(extra) || 0];
      if (!opt) {
        await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Option unavailable" });
        return { handled: true };
      }
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: `Selected: ${opt.buttonText}`,
      });
      const targetRoute = route || {
        id: createRouteId(),
        label: `Chat ${chatId}`,
        chatId,
        threadId,
        mode: "interactive",
        conversationId: deck.conversationId,
        model: config.defaultModel || "inherit",
        autoReply: true,
        liveProgress: config.events.liveProgress !== false,
      };
      await dispatchPromptToAgent(
        dataDir,
        config,
        { ...targetRoute, conversationId: deck.conversationId || targetRoute.conversationId },
        msg,
        opt.replyValue
      );
      return { handled: true };
    }
  }

  // Human-in-the-loop telegram_ask decision button: ask:<askId>:<idx>
  if (data.startsWith("ask:")) {
    const [, askId, optIdxRaw] = data.split(":");
    const stateNow = loadState(dataDir);
    const pending = stateNow.pendingAsks?.[askId];
    if (pending) {
      const optIdx = Number(optIdxRaw);
      const chosen = pending.options?.[optIdx] ?? data;
      const actor = cbq.from?.username ? `@${cbq.from.username}` : cbq.from?.first_name || fromId;
      updateState(dataDir, (s) => {
        if (s.pendingAsks?.[askId]) {
          s.pendingAsks[askId].status = "answered";
          s.pendingAsks[askId].answer = chosen;
          s.pendingAsks[askId].answeredBy = actor;
          s.pendingAsks[askId].answeredAt = new Date().toISOString();
        }
        s.stats.localCommandsHandled += 1;
        return s;
      });
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: `Selected: ${String(chosen).slice(0, 40)}`,
      });
      if (msg.message_id) {
        await editMessageText(config.botToken, {
          chatId,
          messageId: msg.message_id,
          text:
            `✅ <b>Decision recorded</b>\n\n` +
            `${escapeHtml(pending.question)}\n\n` +
            `👉 <b>${escapeHtml(chosen)}</b> <i>(${escapeHtml(actor)})</i>`,
        });
      }
      appendEvent(dataDir, {
        kind: "decision_answered",
        direction: "in",
        chatId,
        threadId,
        conversationId: pending.conversationId || null,
        summary: `${pending.question.slice(0, 60)} -> ${chosen}`,
        tokens: 0,
      });
      // If async (not waited synchronously) and bound to a conversation, push answer directly
      if (pending.asyncForward && pending.conversationId) {
        await sendToAntigravityConversation({
          conversationId: pending.conversationId,
          content: `[Telegram Decision for "${pending.question}"]: ${chosen} (by ${actor})`,
          asUser: true,
        });
      }
      return { handled: true, askId, answer: chosen };
    }
  }

  // Forward custom agent-created callback buttons to the bound conversation!
  await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: `Sent: ${data.slice(0, 24)}` });
  const state = loadState(dataDir);
  const mapped = msg.message_id ? state.messageMap[`${chatId}:${msg.message_id}`] : null;
  const targetRoute = route || {
    id: mapped?.routeId || createRouteId(),
    label: `Chat ${chatId}`,
    chatId,
    threadId,
    mode: "interactive",
    conversationId: mapped?.conversationId || null,
    model: config.defaultModel || "inherit",
    autoReply: true,
    liveProgress: config.events.liveProgress !== false,
  };
  const effectiveConvId = mapped?.conversationId || targetRoute.conversationId;
  await dispatchPromptToAgent(
    dataDir,
    config,
    { ...targetRoute, conversationId: effectiveConvId },
    msg,
    `[Telegram inline button pressed: ${data}]`
  );
  return { handled: true };
}

async function dispatchPromptToAgent(dataDir, config, route, msg, promptText, opts = {}) {
  const chatId = String(route.chatId);
  const threadId = route.threadId ?? null;
  const token = config.botToken;

  // Immediate typing feedback
  await sendChatAction(token, { chatId, threadId, action: "typing" });

  let progressMsgId = null;
  if (config.events.liveProgress && route.liveProgress !== false) {
    const sent = await sendMessage(token, {
      chatId,
      threadId,
      text: "⏳ <i>Thinking...</i>",
      disableNotification: true,
      replyToMessageId: msg?.message_id || null,
    });
    if (sent.ok && sent.result?.message_id) {
      progressMsgId = sent.result.message_id;
    }
  }

  let conversationId = route.conversationId;
  let dispatchResult = null;

  if (conversationId) {
    dispatchResult = await sendToAntigravityConversation({
      conversationId,
      content: promptText,
      model: route.model || config.defaultModel || "inherit",
      asUser: true,
    });
    // If conversation disappeared or failed, fall back to creating a fresh one
    if (!dispatchResult.ok && /not found|deleted|invalid/i.test(dispatchResult.error || "")) {
      conversationId = null;
    }
  }

  if (!conversationId) {
    const title = opts.customTitle || `${route.label}: ${promptText.slice(0, 48)}`;
    dispatchResult = await createAntigravityConversation({
      prompt: promptText,
      title,
      model: route.model || config.defaultModel || "inherit",
    });
    if (dispatchResult.ok && dispatchResult.conversationId) {
      conversationId = dispatchResult.conversationId;
      updateConfig(dataDir, (cfg) => {
        const target = cfg.routes.find((r) => r.id === route.id);
        if (target) {
          target.conversationId = conversationId;
          target.autoReply = true;
          target.lastActivityAt = new Date().toISOString();
        }
        return cfg;
      });
    }
  }

  if (!dispatchResult?.ok) {
    updateState(dataDir, (s) => {
      s.stats.errors += 1;
      return s;
    });
    const errText = `🔴 <b>Could not reach Antigravity</b>\n<code>${escapeHtml(
      String(dispatchResult?.error || "Unknown error").slice(0, 400)
    )}</code>`;
    if (progressMsgId) {
      await editMessageText(token, { chatId, messageId: progressMsgId, text: errText });
    } else {
      await sendMessage(token, { chatId, threadId, text: errText });
    }
    appendEvent(dataDir, {
      kind: "dispatch_error",
      direction: "in",
      chatId,
      threadId,
      routeId: route.id,
      summary: String(dispatchResult?.error || "Dispatch failed").slice(0, 140),
      tokens: 0,
    });
    return { ok: false, error: dispatchResult?.error };
  }

  // Track session + live progress message so PreToolUse & Stop hooks update/reply with 0 tokens!
  updateState(dataDir, (s) => {
    s.stats.messagesIn += 1;
    s.stats.estimatedTokensSaved += TOKENS_SAVED_HOOK_EVENT;
    if (conversationId) {
      const prev = s.sessions[conversationId] || { id: conversationId };
      s.sessions[conversationId] = {
        ...prev,
        id: conversationId,
        title: prev.title || opts.customTitle || route.label,
        status: "running",
        lastActiveAt: new Date().toISOString(),
        activeRouteId: route.id,
        progressMessageId: progressMsgId,
        progressChatId: chatId,
        progressThreadId: threadId,
        lastProgressAt: Date.now(),
        replyToMessageId: msg?.message_id || null,
        lastInputWasVoice: Boolean(opts.isVoiceInput),
        voiceSentInTurn: false,
      };
      if (progressMsgId) {
        s.messageMap[`${chatId}:${progressMsgId}`] = {
          conversationId,
          routeId: route.id,
          threadId,
          ts: Date.now(),
        };
      }
    }
    return s;
  });

  appendEvent(dataDir, {
    kind: "message_in",
    direction: "in",
    chatId,
    threadId,
    routeId: route.id,
    conversationId,
    summary: promptText.slice(0, 120),
    tokens: 0,
  });

  return { ok: true, conversationId };
}

/**
 * Main entry point for every incoming Telegram update.
 */
export async function processTelegramUpdate(dataDir, update) {
  const config = loadConfig(dataDir);
  if (!config.botToken) return { handled: false };

  if (update.callback_query) {
    return handleCallbackQuery(dataDir, config, update.callback_query);
  }

  const msg = update.message;
  if (!msg) return { handled: false };

  let text = (msg.text || msg.caption || "").trim();
  const parsedCmd = extractCommand(text);

  // 1. Check 1-tap Deep-Link Pairing (/start pair_CODE or /pair CODE) BEFORE admin gate
  if (parsedCmd) {
    if (parsedCmd.cmd === "start" && /^pair[_-]([a-zA-Z0-9]+)$/i.test(parsedCmd.arg)) {
      const code = parsedCmd.arg.replace(/^pair[_-]/i, "");
      return handlePairing(dataDir, config, msg, code);
    }
    if (parsedCmd.cmd === "pair" && parsedCmd.arg) {
      return handlePairing(dataDir, config, msg, parsedCmd.arg);
    }
  }

  // 2. Security gate: only paired admins
  const senderId = String(msg.from?.id || "");
  if (!isAdminUser(config, senderId)) {
    return { handled: false, ignored: "unauthorized" };
  }

  if (!config.enabled) {
    return { handled: false, ignored: "disabled" };
  }

  // 3. Ensure route exists (auto-discovers DM, groups, and Forum Topics!)
  const route = ensureRoute(dataDir, msg);

  // 3b. Handle zero-server Mini App form submissions (/start ui_<formId>_<b64> or /form_<formId> <json>)
  if (parsedCmd) {
    let formId = null;
    let submittedObj = null;

    if (parsedCmd.cmd === "start" && /^ui_([a-zA-Z0-9]+)_([A-Za-z0-9_-]+)$/.test(parsedCmd.arg)) {
      const [, fid, b64] = parsedCmd.arg.match(/^ui_([a-zA-Z0-9]+)_([A-Za-z0-9_-]+)$/);
      formId = fid;
      const arr = decodeCompactFormSubmission(b64);
      const pending = loadState(dataDir).pendingForms?.[fid];
      if (Array.isArray(arr) && pending?.fields) {
        submittedObj = Object.fromEntries(
          pending.fields.map((f, idx) => [f.name || f.label || `field_${idx}`, arr[idx]])
        );
      } else if (arr && typeof arr === "object") {
        submittedObj = arr;
      }
    } else if (/^form_([a-zA-Z0-9]+)$/.test(parsedCmd.cmd) && parsedCmd.arg) {
      formId = parsedCmd.cmd.slice(5);
      try {
        submittedObj = JSON.parse(parsedCmd.arg);
      } catch {
        submittedObj = { raw: parsedCmd.arg };
      }
    }

    if (formId && submittedObj) {
      const pending = loadState(dataDir).pendingForms?.[formId];
      updateState(dataDir, (s) => {
        if (s.pendingForms?.[formId]) {
          s.pendingForms[formId].status = "submitted";
          s.pendingForms[formId].values = submittedObj;
        }
        s.stats.localCommandsHandled += 1;
        return s;
      });
      await sendMessage(config.botToken, {
        chatId: msg.chat.id,
        threadId: msg.message_thread_id,
        text:
          `✅ <b>Form submitted:</b> ${escapeHtml(pending?.title || formId)}\n` +
          `<pre><code>${escapeHtml(JSON.stringify(submittedObj, null, 2))}</code></pre>`,
      });
      const targetConv = pending?.conversationId || route.conversationId;
      return dispatchPromptToAgent(
        dataDir,
        loadConfig(dataDir),
        { ...route, conversationId: targetConv },
        msg,
        `[Telegram Interactive Form "${pending?.title || formId}" submitted]:\n${JSON.stringify(submittedObj, null, 2)}`
      );
    }
  }

  // 4. Handle zero-token local slash commands
  if (parsedCmd) {
    const handled = await handleLocalCommand(dataDir, loadConfig(dataDir), msg, route, parsedCmd);
    if (handled) return { handled: true, localCommand: parsedCmd.cmd };
  }

  if (route.mode === "notifications_only") {
    return { handled: true, ignored: "notifications_only" };
  }

  // In shared group chats: optionally require @bot_username mention or reply to bot
  const isGroup = msg.chat?.type === "group" || msg.chat?.type === "supergroup";
  const botUsername = config.botInfo?.username || "";
  const botId = config.botInfo?.id;
  if (isGroup && botUsername) {
    const mentionRe = new RegExp(`@${botUsername.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const isMentioned = mentionRe.test(text);
    const isReplyToBot = Boolean(botId && msg.reply_to_message?.from?.id === botId);
    if (route.mentionOnly && !isMentioned && !isReplyToBot) {
      return { handled: false, ignored: "group_mention_required" };
    }
    if (isMentioned) {
      // Clean leading @bot_username from prompt text
      const cleaned = text.replace(mentionRe, "").trim();
      if (cleaned) text = cleaned;
    }
  }

  // 5. Download any attachment (photo, document, voice, audio, video)
  const { uploadsDir: defaultUploads } = getDataPaths(dataDir);
  const uploadsDir = config.uploadsDir || defaultUploads;
  const attachment = await downloadAttachment(
    config.botToken,
    msg,
    uploadsDir,
    config.events.maxFileSizeMb || 20
  );

  let prompt = text;
  const isVoiceOrAudio =
    attachment?.fileType === "voice" ||
    attachment?.fileType === "audio" ||
    attachment?.fileType === "video_note";
  if (attachment?.localPath) {
    const durTag = attachment.duration ? ` (${attachment.duration}s)` : "";
    const note = isVoiceOrAudio
      ? `[Telegram ${attachment.fileType}${durTag} saved at: ${attachment.localPath} — listen to this audio file using read_file to hear the user's spoken request and answer it. You may also send a spoken voice reply with telegram_send(ttsText: "...") or mediaType: "voice".]`
      : `[Attached ${attachment.fileType} saved at: ${attachment.localPath}]`;
    prompt = prompt ? `${prompt}\n\n${note}` : note;
  } else if (attachment?.skipped) {
    await sendMessage(config.botToken, {
      chatId: msg.chat.id,
      threadId: msg.message_thread_id,
      text: `⚠️ Attachment skipped (${escapeHtml(attachment.reason)}).`,
    });
    if (!prompt) return { handled: true };
  } else if (attachment?.error) {
    await sendMessage(config.botToken, {
      chatId: msg.chat.id,
      threadId: msg.message_thread_id,
      text: `⚠️ Could not download ${escapeHtml(attachment.fileType || "attachment")}: <code>${escapeHtml(attachment.error)}</code>`,
    });
    if (!prompt) return { handled: true };
  }

  if (!prompt) return { handled: false };

  // Record in Capture Inbox so user can 1-click Attach-to-Prompt in Antigravity Side Panel!
  const inboxItem = {
    id: `in_${msg.chat.id}_${msg.message_id || Date.now()}`,
    chatId: String(msg.chat.id),
    threadId: msg.message_thread_id != null ? Number(msg.message_thread_id) : null,
    routeId: route.id,
    routeLabel: route.label,
    fromName: msg.from?.username ? `@${msg.from.username}` : msg.from?.first_name || "Admin",
    text: text || "",
    attachment: attachment?.localPath
      ? {
          fileType: attachment.fileType,
          fileName: attachment.fileName || path.basename(attachment.localPath),
          localPath: attachment.localPath,
          bytes: attachment.bytes || 0,
        }
      : null,
    mode: route.mode,
    ts: new Date().toISOString(),
  };

  updateState(dataDir, (s) => {
    s.inbox.unshift(inboxItem);
    return s;
  });

  // Capture-only mode: zero LLM tokens, saved directly to Antigravity Side Panel Inbox!
  if (route.mode === "capture_only") {
    recordLocalCommandStat(dataDir);
    await sendMessage(config.botToken, {
      chatId: msg.chat.id,
      threadId: msg.message_thread_id,
      disableNotification: true,
      replyToMessageId: msg.message_id,
      text: `📥 <b>Captured to Antigravity Inbox</b> (0 tokens)\nOpen <i>Telegram Bridge</i> side panel to attach to any prompt.`,
    });
    appendEvent(dataDir, {
      kind: "inbox_captured",
      direction: "in",
      chatId: String(msg.chat.id),
      threadId: inboxItem.threadId,
      routeId: route.id,
      summary: (text || attachment?.fileType || "Captured item").slice(0, 120),
      tokens: 0,
    });
    return { handled: true, captured: true };
  }

  // 6. Reply-to-Route: if replying to a prior bot message, route to THAT exact conversation!
  let effectiveRoute = route;
  const replyId = msg.reply_to_message?.message_id;
  if (replyId) {
    const state = loadState(dataDir);
    const mapped = state.messageMap[`${msg.chat.id}:${replyId}`];
    if (mapped?.conversationId) {
      effectiveRoute = { ...route, conversationId: mapped.conversationId };
    }
  }

  // 7. Dispatch to Antigravity conversation (0 polling tokens!)
  return dispatchPromptToAgent(dataDir, loadConfig(dataDir), effectiveRoute, msg, prompt, {
    isVoiceInput: attachment?.fileType === "voice" || attachment?.fileType === "audio",
  });
}
