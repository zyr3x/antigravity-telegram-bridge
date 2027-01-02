import { DEFAULT_ANTIGRAVITY_MODELS } from "../agentapi.mjs";
import { escapeHtml } from "../formatter.mjs";
import {
  appendEvent,
  createRouteId,
  findRouteForTelegram,
  isPairingValid,
  loadConfig,
  loadState,
  recordFailedPairingAttempt,
  resolveEffectiveVoiceMode,
  updateConfig,
  updateState,
} from "../store.mjs";
import { buildInlineKeyboard, sendMessage, setMyCommands } from "../telegram-api.mjs";
import { dispatchPromptToAgent } from "./dispatch.mjs";
import {
  createTopicRouteForNewChat,
  getForumContext,
  normalizeForumThreadId,
  openConversationAsForumTopic,
  sendTopicLockedNotice,
  syncForumTopicNames,
} from "./forum.mjs";
import {
  VOICE_MODE_LABELS,
  deriveRouteLabel,
  getMergedProjects,
  getMergedSessions,
  recordLocalCommandStat,
  sendChatsPicker,
  sendModelsPicker,
  sendProjectsPicker,
  sendStatusMessage,
  sendVoiceSettingsPicker,
} from "./menus.mjs";
import { getAllBotCommands, getRegisteredCommand } from "./registry.mjs";

export async function handlePairing(dataDir, config, msg, candidateCode) {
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

  // Register clean native Telegram slash commands menu (built-in + registered extensions)
  await setMyCommands(config.botToken, getAllBotCommands());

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

export async function handleLocalCommand(dataDir, config, msg, route, parsed) {
  const chatId = String(msg.chat.id);
  const threadId = normalizeForumThreadId(msg);
  const forum = getForumContext(config, msg, route);
  const cmd = String(parsed.cmd || "").toLowerCase();
  const arg = parsed.arg ?? parsed.args ?? "";

  if (cmd === "ping") {
    recordLocalCommandStat(dataDir);
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: "🏓 <b>Pong!</b> Event-driven bridge online · <code>0 tokens</code>",
    });
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "help" || (cmd === "start" && !arg)) {
    recordLocalCommandStat(dataDir);
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: [
        "<b>🔗 Bridge for Telegram Commands</b> <i>(0 LLM tokens)</i>",
        "",
        "• <code>/menu</code> or <code>/status</code> — interactive control panel (Projects, Chats, Model, Voice, Mute)",
        "• <code>/projects</code> — browse Antigravity projects &amp; pick target for new chats/topics",
        "• <code>/chats</code> or <code>/join</code> — browse all conversations with ◀ Prev / Next ▶",
        "• <code>/voice [auto|off|always|only]</code> — configure or mute voice replies",
        "• <code>/model [id]</code> — browse &amp; pick Antigravity models",
        "• <code>/new [title]</code> — start a fresh conversation",
        "• <code>/leave</code> — detach &amp; unsubscribe from current conversation",
        "• <code>/bind [label]</code> — register this chat or topic as a route",
        "• <code>/mute</code> / <code>/unmute</code> — temporarily mute auto-replies",
        "• <b>Tip:</b> Reply to any bot message to route directly to that conversation!",
      ].join("\n"),
      replyMarkup: buildInlineKeyboard([
        [
          { text: "🎛 Open Control Menu", callback_data: "act:menu" },
          { text: "📋 Chats", callback_data: "act:chats" },
        ],
        [
          { text: "🎙 Voice Settings", callback_data: "act:voice" },
          { text: "🧠 Models", callback_data: "act:models" },
        ],
      ]),
    });
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "status" || cmd === "menu") {
    recordLocalCommandStat(dataDir);
    await sendStatusMessage(dataDir, config, chatId, threadId, route, { forum });
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "voice") {
    recordLocalCommandStat(dataDir);
    const norm = arg.toLowerCase().trim();
    const aliases = {
      off: "off",
      mute: "off",
      none: "off",
      text: "off",
      auto: "auto",
      on: "auto",
      always: "always",
      all: "always",
      only: "only",
      voice_only: "only",
      inherit: "inherit",
      default: "inherit",
    };
    if (norm && aliases[norm]) {
      const nextMode = aliases[norm];
      let updatedRoute = route;
      updateConfig(dataDir, (cfg) => {
        const target = cfg.routes.find((r) => r.id === route.id);
        if (target) {
          target.voiceMode = nextMode;
          updatedRoute = target;
        }
        return cfg;
      });
      const eff = resolveEffectiveVoiceMode(loadConfig(dataDir), updatedRoute);
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        text: `🎙 Voice replies for <b>${escapeHtml(route.label)}</b> set to <b>${escapeHtml(VOICE_MODE_LABELS[eff] || eff)}</b>.`,
        replyMarkup: buildInlineKeyboard([
          [
            { text: "🎙 Voice Options", callback_data: "act:voice" },
            { text: "⬅️ Control Menu", callback_data: "act:menu" },
          ],
        ]),
      });
      return { handled: true, localCommand: cmd };
    }
    await sendVoiceSettingsPicker(dataDir, config, chatId, threadId, route);
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "projects" || cmd === "project") {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        action: "switch",
      });
      return { handled: true, localCommand: cmd, topicLocked: true };
    }
    if (arg) {
      const norm = arg.toLowerCase().trim();
      if (norm === "auto" || norm === "default" || norm === "clear") {
        updateConfig(dataDir, (cfg) => {
          const target = cfg.routes.find((r) => r.id === route.id);
          if (target) {
            target.projectId = "";
            target.projectName = "";
          }
          return cfg;
        });
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text: "🌐 Project reset to <b>Auto (App Default)</b>.",
        });
        return { handled: true, localCommand: cmd, projectId: "" };
      }
      const projects = await getMergedProjects(dataDir, 80);
      let picked = null;
      if (/^\d+$/.test(norm)) {
        picked = projects[Number(norm) - 1] || null;
      } else {
        picked =
          projects.find((p) => p.name.toLowerCase() === norm || p.id.toLowerCase().startsWith(norm)) ||
          projects.find((p) => p.name.toLowerCase().includes(norm)) ||
          null;
      }
      if (picked) {
        updateConfig(dataDir, (cfg) => {
          const target = cfg.routes.find((r) => r.id === route.id);
          if (target) {
            target.projectId = picked.id;
            target.projectName = picked.name;
          }
          return cfg;
        });
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text:
            `📁 <b>Active Project:</b> <b>${escapeHtml(picked.name)}</b> (<code>${escapeHtml(picked.id.slice(0, 8))}</code>)\n` +
            `New chats${forum.enabled && forum.isGeneral ? " &amp; topics from #General" : ""} will be created inside this project.`,
          replyMarkup: buildInlineKeyboard([
            [
              { text: `📋 Chats in ${picked.name.slice(0, 22)}`, callback_data: `chpj:${picked.id.slice(0, 18)}:0` },
              { text: "➕ New Chat", callback_data: "act:new" },
            ],
            [
              { text: "📁 All Projects", callback_data: "act:projects" },
              { text: "⬅️ Menu", callback_data: "act:menu" },
            ],
          ]),
        });
        return { handled: true, localCommand: cmd, projectId: picked.id, projectName: picked.name };
      }
    }
    await sendProjectsPicker(dataDir, config, chatId, threadId, route, { page: 0, forum });
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "chats" || cmd === "sessions" || cmd === "join") {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        action: "switch",
      });
      return { handled: true, localCommand: cmd, topicLocked: true };
    }
    await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route, { forum });
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "leave" || cmd === "detach" || cmd === "unsubscribe") {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        action: "leave",
      });
      return { handled: true, localCommand: cmd, topicLocked: true };
    }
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
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "sync_topics") {
    recordLocalCommandStat(dataDir);
    if (!forum.isForum) {
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        text: "ℹ️ <code>/sync_topics</code> works inside Telegram Forum Supergroups with Topics enabled.",
      });
      return { handled: true, localCommand: cmd };
    }
    const sessions = await getMergedSessions(dataDir, 80);
    const syncRes = await syncForumTopicNames(dataDir, config, {
      chatId,
      groupTitle: forum.groupTitle,
      sessions,
      targetThreadId: forum.isSubTopic ? threadId : null,
    });
    const summaryLines = [`🏷 <b>Topic Name Sync</b>`];
    if (syncRes.renamed.length > 0) {
      summaryLines.push(
        `✅ Renamed <b>${syncRes.renamed.length}</b> topic(s):`,
        ...syncRes.renamed.slice(0, 8).map((r) => `• #${r.threadId}: <i>${escapeHtml(r.from)}</i> → <b>${escapeHtml(r.to)}</b>`)
      );
    } else if (syncRes.unchanged.length > 0) {
      summaryLines.push(`✅ All <b>${syncRes.unchanged.length}</b> bound topic(s) already match their Antigravity chat titles.`);
    } else {
      summaryLines.push("ℹ️ No bound topics with known chat titles found to rename.");
    }
    if (syncRes.errors.length > 0) {
      summaryLines.push(`⚠️ ${syncRes.errors.length} error(s): <code>${escapeHtml(syncRes.errors[0].error.slice(0, 120))}</code>`);
    }
    await sendMessage(config.botToken, {
      chatId,
      threadId,
      text: summaryLines.join("\n"),
    });
    return { handled: true, localCommand: cmd, syncRes };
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
    return { handled: true, localCommand: cmd };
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
    return { handled: true, localCommand: cmd };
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
        return { handled: true, localCommand: cmd };
      }
    }

    await sendModelsPicker(dataDir, config, chatId, threadId, route, { page: 0 });
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "switch") {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        action: "switch",
      });
      return { handled: true, localCommand: cmd, topicLocked: true };
    }
    const sessions = await getMergedSessions(dataDir);
    let target = null;
    if (/^\d+$/.test(arg)) {
      target = sessions[Number(arg) - 1] || null;
    } else if (arg) {
      target = sessions.find((s) => s.id.startsWith(arg)) || null;
    }
    if (!target) {
      await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route, { forum });
      return { handled: true, localCommand: cmd };
    }
    if (forum.enabled && forum.isGeneral) {
      const opened = await openConversationAsForumTopic(dataDir, config, {
        chatId,
        groupTitle: forum.groupTitle,
        chatUsername: forum.chatUsername,
        conversationId: target.id,
        title: target.title,
        model: route.model,
        voiceMode: route.voiceMode,
      });
      if (!opened.ok) {
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text: `⚠️ Could not open topic: <code>${escapeHtml(opened.error)}</code>`,
        });
        return { handled: true, localCommand: cmd, error: opened.error };
      }
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        text: opened.reused
          ? `📌 Already open in topic <b>#${escapeHtml(opened.topicName)}</b> (<code>${target.id.slice(0, 8)}</code>).`
          : `✨ Opened topic <b>#${escapeHtml(opened.topicName)}</b> (<code>${target.id.slice(0, 8)}</code>).`,
        replyMarkup: opened.topicUrl
          ? buildInlineKeyboard([[{ text: `↗️ Open #${opened.topicName.slice(0, 28)}`, url: opened.topicUrl }]])
          : null,
      });
      return { handled: true, localCommand: cmd, openedTopicId: opened.threadId, reused: opened.reused };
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
    return { handled: true, localCommand: cmd };
  }

  if (cmd === "new") {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        action: "new",
      });
      return { handled: true, localCommand: cmd, topicLocked: true };
    }
    if (forum.enabled && forum.isGeneral) {
      if (!arg) {
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text:
            "✨ <b>Forum Topic Hub (#General)</b>\n" +
            "Send your prompt right here (or run <code>/new Task title</code>) — I'll automatically create a dedicated Forum Topic named after it and start a fresh Antigravity conversation inside.",
          replyMarkup: buildInlineKeyboard([[{ text: "📋 Open Existing Chat as Topic", callback_data: "act:chats" }]]),
        });
        return { handled: true, localCommand: cmd };
      }
      const created = await createTopicRouteForNewChat(dataDir, config, {
        chatId,
        groupTitle: forum.groupTitle,
        chatUsername: forum.chatUsername,
        topicTitle: arg.slice(0, 64),
        model: route.model,
        voiceMode: route.voiceMode,
        projectId: route.projectId || "",
        projectName: route.projectName || "",
      });
      if (!created.ok) {
        await sendMessage(config.botToken, {
          chatId,
          threadId,
          text: `⚠️ Could not create topic: <code>${escapeHtml(created.error)}</code>`,
        });
        return { handled: true, localCommand: cmd, error: created.error };
      }
      const projNote = route.projectName ? ` in <b>📁 ${escapeHtml(route.projectName)}</b>` : "";
      await sendMessage(config.botToken, {
        chatId,
        threadId,
        replyToMessageId: msg.message_id || null,
        text: `✨ Created topic <b>#${escapeHtml(created.topicName)}</b>${projNote} — starting Antigravity chat inside.`,
        replyMarkup: created.topicUrl
          ? buildInlineKeyboard([[{ text: `↗️ Open #${created.topicName.slice(0, 28)}`, url: created.topicUrl }]])
          : null,
      });
      await dispatchPromptToAgent(
        dataDir,
        loadConfig(dataDir),
        created.route,
        { ...msg, message_id: null, message_thread_id: created.threadId },
        arg,
        { customTitle: created.topicName }
      );
      return { handled: true, localCommand: cmd, createdTopicId: created.threadId };
    }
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
      return { handled: true, localCommand: cmd };
    }
    // Start immediately with arg as prompt/title
    await dispatchPromptToAgent(dataDir, loadConfig(dataDir), { ...route, conversationId: null }, msg, arg, {
      customTitle: arg.slice(0, 60),
    });
    return { handled: true, localCommand: cmd };
  }

  // Zero-token custom registered slash command fallback
  const custom = getRegisteredCommand(cmd);
  if (custom) {
    recordLocalCommandStat(dataDir);
    const argsText = parsed.args ?? parsed.arg ?? "";
    await custom.handler({
      dataDir,
      config,
      route,
      msg,
      chatId,
      threadId,
      command: cmd,
      args: argsText,
      reply: (text, opts = {}) => sendMessage(config.botToken, { chatId, threadId, text, ...opts }),
    });
    return { handled: true, customCommand: cmd };
  }

  return { handled: false };
}
