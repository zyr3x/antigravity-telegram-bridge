import { sendToAntigravityConversation } from "../agentapi.mjs";
import { escapeHtml } from "../formatter.mjs";
import {
  MAX_WEBAPP_URL_LEN,
  buildDeckKeyboard,
  buildViewerUrl,
  collectWorkspaceGitDiff,
  renderWidgetTelegramPreview,
} from "../smart-ui.mjs";
import {
  appendEvent,
  createRouteId,
  findRouteForTelegram,
  isAdminUser,
  loadConfig,
  loadState,
  resolveEffectiveVoiceMode,
  updateConfig,
  updateState,
} from "../store.mjs";
import {
  answerCallbackQuery,
  buildInlineKeyboard,
  editMessageText,
  sendBufferDocument,
  sendMessage,
} from "../telegram-api.mjs";
import { dispatchPromptToAgent } from "./dispatch.mjs";
import {
  getForumContext,
  normalizeForumThreadId,
  openConversationAsForumTopic,
  sendTopicLockedNotice,
  syncForumTopicNames,
} from "./forum.mjs";
import {
  VOICE_MODE_LABELS,
  deliverMenuScreen,
  ensureRoute,
  getMergedProjects,
  getMergedSessions,
  recordLocalCommandStat,
  sendChatsPicker,
  sendModelsPicker,
  sendProjectsPicker,
  sendStatusMessage,
  sendVoiceSettingsPicker,
} from "./menus.mjs";

export async function handleCallbackQuery(dataDir, config, cbq) {
  const fromId = String(cbq.from?.id || "");
  if (cbq.from?.is_bot || !isAdminUser(config, fromId)) {
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Unauthorized" });
    return { handled: true };
  }

  const msg = cbq.message || {};
  const chatId = String(msg.chat?.id || fromId);
  const threadId = normalizeForumThreadId(msg);
  const route = msg.chat ? ensureRoute(dataDir, msg) : findRouteForTelegram(config, chatId, threadId);
  const forum = getForumContext(loadConfig(dataDir), msg, route);
  const data = String(cbq.data || "");

  const editMessageId = msg.message_id || null;

  if (data === "act:noop") {
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    return { handled: true };
  }

  if (data === "act:hub_toggle") {
    recordLocalCommandStat(dataDir);
    let nextVal = true;
    updateConfig(dataDir, (cfg) => {
      nextVal = cfg.events.forumTopicHub === false;
      cfg.events.forumTopicHub = nextVal;
      return cfg;
    });
    const freshCfg = loadConfig(dataDir);
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: nextVal ? "Forum Topic Hub enabled (1 Topic = 1 Chat)" : "Forum Topic Hub disabled",
    });
    await sendStatusMessage(dataDir, freshCfg, chatId, threadId, route, {
      editMessageId,
      forum: getForumContext(freshCfg, msg, route),
    });
    return { handled: true, forumTopicHub: nextVal };
  }

  if (data === "act:sync_topics" || data === "act:rename_topic") {
    recordLocalCommandStat(dataDir);
    const sessions = await getMergedSessions(dataDir, 80);
    const syncRes = await syncForumTopicNames(dataDir, loadConfig(dataDir), {
      chatId,
      groupTitle: forum.groupTitle,
      sessions,
      targetThreadId: data === "act:rename_topic" && forum.isSubTopic ? threadId : null,
    });
    const toastText =
      syncRes.renamed.length > 0
        ? `Renamed ${syncRes.renamed.length} topic(s)`
        : syncRes.errors.length > 0
          ? `Sync error: ${syncRes.errors[0].error.slice(0, 40)}`
          : "All topic names already match";
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: toastText });
    const summaryLines = [`🏷 <b>Topic Name Sync</b>`];
    if (syncRes.renamed.length > 0) {
      summaryLines.push(
        `✅ Renamed <b>${syncRes.renamed.length}</b> topic(s):`,
        ...syncRes.renamed.slice(0, 8).map((r) => `• #${r.threadId}: <i>${escapeHtml(r.from)}</i> → <b>${escapeHtml(r.to)}</b>`)
      );
    } else if (syncRes.unchanged.length > 0) {
      summaryLines.push(`✅ All <b>${syncRes.unchanged.length}</b> bound topic(s) already match their chat titles.`);
    } else {
      summaryLines.push("ℹ️ No bound topics with known chat titles found.");
    }
    if (syncRes.errors.length > 0) {
      summaryLines.push(`⚠️ <code>${escapeHtml(syncRes.errors[0].error.slice(0, 120))}</code>`);
    }
    await deliverMenuScreen(config.botToken, {
      chatId,
      threadId,
      editMessageId,
      text: summaryLines.join("\n"),
      replyMarkup: buildInlineKeyboard([[{ text: "⬅️ Control Menu", callback_data: "act:menu" }]]),
    });
    return { handled: true, syncRes };
  }

  if (data === "act:projects" || data.startsWith("pjpg:")) {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Locked 1:1 — pick projects in #General",
      });
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        editMessageId,
        action: "switch",
      });
      return { handled: true, topicLocked: true };
    }
    const page = data.startsWith("pjpg:") ? Number(data.slice(5)) || 0 : 0;
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    await sendProjectsPicker(dataDir, loadConfig(dataDir), chatId, threadId, route, { page, editMessageId, forum });
    return { handled: true };
  }

  if (data.startsWith("pj:")) {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Locked 1:1 — pick projects in #General",
      });
      return { handled: true, topicLocked: true };
    }
    const prefix = data.slice(3);
    if (prefix === "auto") {
      if (route) {
        updateConfig(dataDir, (cfg) => {
          const r = cfg.routes.find((item) => item.id === route.id);
          if (r) {
            r.projectId = "";
            r.projectName = "";
          }
          return cfg;
        });
      }
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Project: Auto (Default)" });
      const freshCfg = loadConfig(dataDir);
      const updatedRoute = freshCfg.routes.find((r) => r.id === route?.id) || route;
      await sendStatusMessage(dataDir, freshCfg, chatId, threadId, updatedRoute, {
        editMessageId,
        forum: getForumContext(freshCfg, msg, updatedRoute),
      });
      return { handled: true, projectId: "" };
    }

    const projects = await getMergedProjects(dataDir, 80);
    const match = projects.find((p) => p.id.startsWith(prefix));
    if (!match) {
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Project not found" });
      return { handled: true };
    }
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.projectId = match.id;
          r.projectName = match.name;
        }
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: `Project: ${match.name.slice(0, 30)}`,
    });
    const scopeHint =
      forum.enabled && forum.isGeneral
        ? `New topics &amp; chats started from <b>#General</b> will be created directly inside <b>${escapeHtml(match.name)}</b>.\nSend your task right here or open an existing chat from this project below:`
        : `New chats started from here will be created inside <b>${escapeHtml(match.name)}</b>.`;
    await deliverMenuScreen(config.botToken, {
      chatId,
      threadId,
      editMessageId,
      text: `📁 <b>Active Project: ${escapeHtml(match.name)}</b> <i>(${match.chatCount} chat${match.chatCount === 1 ? "" : "s"})</i>\n\n${scopeHint}`,
      replyMarkup: buildInlineKeyboard([
        [
          { text: `📋 Chats in ${match.name.slice(0, 22)}`, callback_data: `chpj:${match.id.slice(0, 18)}:0` },
          { text: "➕ New Chat", callback_data: "act:new" },
        ],
        [
          { text: "📁 All Projects", callback_data: "act:projects" },
          { text: "⬅️ Menu", callback_data: "act:menu" },
        ],
      ]),
    });
    return { handled: true, projectId: match.id, projectName: match.name };
  }

  if (data.startsWith("chpj:")) {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Locked 1:1 — open chats from #General",
      });
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        editMessageId,
        action: "switch",
      });
      return { handled: true, topicLocked: true };
    }
    const [, projPrefix, pageRaw] = data.split(":");
    const projects = await getMergedProjects(dataDir, 80);
    const match = projects.find((p) => p.id.startsWith(projPrefix || ""));
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route, {
      page: Number(pageRaw) || 0,
      editMessageId,
      forum,
      projectId: match?.id || "",
      projectName: match?.name || "",
    });
    return { handled: true };
  }

  if (data === "act:chats" || data.startsWith("chpg:")) {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Locked 1:1 — open chats from #General",
      });
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        editMessageId,
        action: "switch",
      });
      return { handled: true, topicLocked: true };
    }
    const page = data.startsWith("chpg:") ? Number(data.slice(5)) || 0 : 0;
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    await sendChatsPicker(dataDir, config.botToken, chatId, threadId, route, { page, editMessageId, forum });
    return { handled: true };
  }

  if (data === "act:models" || data.startsWith("mdpg:")) {
    recordLocalCommandStat(dataDir);
    const page = data.startsWith("mdpg:") ? Number(data.slice(5)) || 0 : 0;
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    await sendModelsPicker(dataDir, loadConfig(dataDir), chatId, threadId, route, { page, editMessageId });
    return { handled: true };
  }

  if (data === "act:voice") {
    recordLocalCommandStat(dataDir);
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    await sendVoiceSettingsPicker(dataDir, loadConfig(dataDir), chatId, threadId, route, { editMessageId });
    return { handled: true };
  }

  if (data.startsWith("vc:")) {
    recordLocalCommandStat(dataDir);
    const nextMode = data.slice(3);
    let updatedRoute = route;
    if (route && ["auto", "off", "always", "only", "inherit"].includes(nextMode)) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.voiceMode = nextMode;
          updatedRoute = r;
        }
        return cfg;
      });
    }
    const freshCfg = loadConfig(dataDir);
    const eff = resolveEffectiveVoiceMode(freshCfg, updatedRoute);
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: `Voice: ${VOICE_MODE_LABELS[eff] || eff}`,
    });
    await sendVoiceSettingsPicker(dataDir, freshCfg, chatId, threadId, updatedRoute, { editMessageId });
    return { handled: true };
  }

  if (data === "act:status" || data === "act:menu") {
    recordLocalCommandStat(dataDir);
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id });
    const freshCfg = loadConfig(dataDir);
    await sendStatusMessage(dataDir, freshCfg, chatId, threadId, route, {
      editMessageId,
      forum: getForumContext(freshCfg, msg, route),
    });
    return { handled: true };
  }

  if (data === "act:leave") {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Topic locked 1:1 — use /mute instead",
      });
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        editMessageId,
        action: "leave",
      });
      return { handled: true, topicLocked: true };
    }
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
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Locked 1:1 — start new chats from #General",
      });
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        editMessageId,
        action: "new",
      });
      return { handled: true, topicLocked: true };
    }
    if (forum.enabled && forum.isGeneral) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Send your task in #General to spawn a new topic",
      });
      await deliverMenuScreen(config.botToken, {
        chatId,
        threadId,
        editMessageId,
        text:
          "✨ <b>Start a New Topic Chat</b>\n\n" +
          "Send your prompt right here in <b>#General</b> (or <code>/new Task title</code>) — I'll automatically create a dedicated Forum Topic named after it and start a fresh Antigravity conversation inside.",
        replyMarkup: buildInlineKeyboard([
          [
            { text: "📋 Open Existing Chat", callback_data: "act:chats" },
            { text: "⬅️ Back", callback_data: "act:menu" },
          ],
        ]),
      });
      return { handled: true };
    }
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
    let updatedRoute = route;
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.autoReply = active;
          updatedRoute = r;
        }
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, {
      callbackQueryId: cbq.id,
      text: active ? "Auto-replies resumed" : "Auto-replies muted",
    });
    if (editMessageId) {
      await sendStatusMessage(dataDir, loadConfig(dataDir), chatId, threadId, updatedRoute, { editMessageId });
    }
    return { handled: true };
  }

  if (data.startsWith("sw:")) {
    recordLocalCommandStat(dataDir);
    if (forum.enabled && forum.isSubTopic) {
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: "Locked 1:1 — open chats from #General",
      });
      await sendTopicLockedNotice(dataDir, config.botToken, {
        chatId,
        threadId,
        route,
        generalUrl: forum.generalUrl,
        editMessageId,
        action: "switch",
      });
      return { handled: true, topicLocked: true };
    }
    const targetPrefix = data.slice(3);
    const sessions = await getMergedSessions(dataDir, 60);
    const match = sessions.find((s) => s.id.startsWith(targetPrefix));
    if (match && route) {
      if (forum.enabled && forum.isGeneral) {
        const opened = await openConversationAsForumTopic(dataDir, loadConfig(dataDir), {
          chatId,
          groupTitle: forum.groupTitle,
          chatUsername: forum.chatUsername,
          conversationId: match.id,
          title: match.title,
          model: route.model,
          voiceMode: route.voiceMode,
          projectId: match.projectId || route.projectId || "",
          projectName: route.projectName || "",
        });
        if (!opened.ok) {
          await answerCallbackQuery(config.botToken, {
            callbackQueryId: cbq.id,
            text: "Could not create topic",
          });
          await deliverMenuScreen(config.botToken, {
            chatId,
            threadId,
            editMessageId,
            text: `⚠️ Could not create topic for <b>${escapeHtml(match.title)}</b>:\n<code>${escapeHtml(opened.error)}</code>`,
            replyMarkup: buildInlineKeyboard([[{ text: "📋 Back to Chats", callback_data: "act:chats" }]]),
          });
          return { handled: true, error: opened.error };
        }
        await answerCallbackQuery(config.botToken, {
          callbackQueryId: cbq.id,
          text: opened.reused ? `Already open: #${opened.topicName.slice(0, 28)}` : `Created #${opened.topicName.slice(0, 28)}`,
        });
        await deliverMenuScreen(config.botToken, {
          chatId,
          threadId,
          editMessageId,
          text: opened.reused
            ? `📌 <b>#${escapeHtml(opened.topicName)}</b> is already open (<code>${match.id.slice(0, 8)}</code>).`
            : `✨ Opened topic <b>#${escapeHtml(opened.topicName)}</b> (<code>${match.id.slice(0, 8)}</code>), locked 1:1.`,
          replyMarkup: buildInlineKeyboard([
            ...(opened.topicUrl ? [[{ text: `↗️ Open #${opened.topicName.slice(0, 28)}`, url: opened.topicUrl }]] : []),
            [
              { text: "📋 All Chats", callback_data: "act:chats" },
              { text: "⬅️ Control Menu", callback_data: "act:menu" },
            ],
          ]),
        });
        return { handled: true, openedTopicId: opened.threadId, reused: opened.reused };
      }

      let updatedRoute = route;
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.conversationId = match.id;
          r.autoReply = true;
          updatedRoute = r;
        }
        return cfg;
      });
      await answerCallbackQuery(config.botToken, {
        callbackQueryId: cbq.id,
        text: `Switched to ${match.title.slice(0, 32)}`,
      });
      await deliverMenuScreen(config.botToken, {
        chatId,
        threadId,
        editMessageId,
        text: `👉 Active conversation: <b>${escapeHtml(match.title)}</b> (<code>${match.id.slice(0, 8)}</code>)`,
        replyMarkup: buildInlineKeyboard([
          [
            { text: "📋 All Chats", callback_data: "act:chats" },
            { text: "⬅️ Control Menu", callback_data: "act:menu" },
          ],
        ]),
      });
    } else {
      await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: "Conversation not found" });
    }
    return { handled: true };
  }

  if (data.startsWith("md:")) {
    recordLocalCommandStat(dataDir);
    const model = data.slice(3);
    let updatedRoute = route;
    if (route) {
      updateConfig(dataDir, (cfg) => {
        const r = cfg.routes.find((item) => item.id === route.id);
        if (r) {
          r.model = model;
          updatedRoute = r;
        }
        return cfg;
      });
    }
    await answerCallbackQuery(config.botToken, { callbackQueryId: cbq.id, text: `Model: ${model}` });
    await deliverMenuScreen(config.botToken, {
      chatId,
      threadId,
      editMessageId,
      text: `🧠 Model for <b>${escapeHtml(updatedRoute?.label || chatId)}</b> set to <code>${escapeHtml(model)}</code>.`,
      replyMarkup: buildInlineKeyboard([
        [
          { text: "🧠 Change Model", callback_data: "act:models" },
          { text: "⬅️ Control Menu", callback_data: "act:menu" },
        ],
      ]),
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
