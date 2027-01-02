import path from "node:path";
import { createAntigravityConversation, sendToAntigravityConversation } from "../agentapi.mjs";
import { escapeHtml } from "../formatter.mjs";
import { getDataPaths } from "../paths.mjs";
import { appendEvent, loadConfig, loadState, updateConfig, updateState } from "../store.mjs";
import {
  buildInlineKeyboard,
  downloadAttachment,
  editMessageText,
  sendChatAction,
  sendMessage,
} from "../telegram-api.mjs";
import { createTopicRouteForNewChat, getForumContext, normalizeForumThreadId } from "./forum.mjs";
import { TOKENS_SAVED_HOOK_EVENT, recordLocalCommandStat } from "./menus.mjs";

export async function dispatchPromptToAgent(dataDir, config, route, msg, promptText, opts = {}) {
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
      projectId: opts.projectId || route.projectId || null,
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
 * Extract non-file Telegram rich message payloads (forward context, venue, location,
 * contact, poll, animated .tgs sticker).
 */
export function extractRichPayloadParts(msg) {
  const extraParts = [];
  if (msg.forward_origin) {
    const fo = msg.forward_origin;
    const src =
      fo.chat?.title ||
      fo.sender_user?.username ||
      fo.sender_user?.first_name ||
      fo.sender_user_name ||
      "Telegram";
    extraParts.push(`[Forwarded from ${src}]`);
  }
  if (msg.venue) {
    extraParts.push(
      `[Telegram Venue: "${msg.venue.title}" — ${msg.venue.address || ""} (${msg.venue.location?.latitude}, ${msg.venue.location?.longitude})]`
    );
  } else if (msg.location) {
    extraParts.push(`[Telegram Location: latitude=${msg.location.latitude}, longitude=${msg.location.longitude}]`);
  }
  if (msg.contact) {
    const cname = [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(" ");
    extraParts.push(`[Telegram Contact: ${cname || "Contact"}, phone=${msg.contact.phone_number}]`);
  }
  if (msg.poll) {
    const opts = (msg.poll.options || []).map((o) => o.text).join(" | ");
    extraParts.push(`[Telegram Poll: "${msg.poll.question}" — Options: ${opts}]`);
  }
  if (msg.sticker && msg.sticker.is_animated) {
    extraParts.push(`[Telegram Animated Sticker ${msg.sticker.emoji || ""}]`.trim());
  }
  return extraParts;
}

/**
 * Download single attachment or coalesced multi-file album and assemble final prompt text.
 */
export async function assembleInboundMediaPrompt(dataDir, config, msg, update, initialText, extraParts) {
  const { uploadsDir: defaultUploads } = getDataPaths(dataDir);
  const uploadsDir = config.uploadsDir || defaultUploads;
  const maxMb = config.events.maxFileSizeMb || 20;
  const albumMsgs =
    Array.isArray(update._albumMessages) && update._albumMessages.length > 1
      ? update._albumMessages
      : [msg];

  let text = initialText;
  if (albumMsgs.length > 1) {
    const combinedCaption = albumMsgs
      .map((m) => (m.text || m.caption || "").trim())
      .filter(Boolean)
      .join("\n");
    if (combinedCaption) text = combinedCaption;
  }

  const downloaded = [];
  const skippedOrErrors = [];
  for (const m of albumMsgs) {
    const att = await downloadAttachment(config.botToken, m, uploadsDir, maxMb);
    if (!att) continue;
    if (att.localPath) downloaded.push(att);
    else if (att.skipped) skippedOrErrors.push(`skipped: ${att.reason}`);
    else if (att.error) skippedOrErrors.push(`${att.fileType || "file"}: ${att.error}`);
  }

  const attachment = downloaded[0] || null;
  let prompt = [extraParts.join("\n"), text].filter(Boolean).join("\n");

  if (downloaded.length === 1) {
    const att = downloaded[0];
    const durTag = att.duration ? ` (${att.duration}s)` : "";
    let note;
    if (att.fileType === "video_note") {
      note = `[Telegram video circle (video_note)${durTag} saved at: ${att.localPath} — inspect both video frames and spoken audio using read_file and respond to the user.]`;
    } else if (att.fileType === "voice" || att.fileType === "audio") {
      note = `[Telegram ${att.fileType}${durTag} saved at: ${att.localPath} — listen to this audio file using read_file to hear the user's spoken request and answer it. You may also send a spoken voice reply with telegram_send(ttsText: "...") or mediaType: "voice".]`;
    } else {
      note = `[Attached ${att.fileType}${durTag} saved at: ${att.localPath}]`;
    }
    prompt = prompt ? `${prompt}\n\n${note}` : note;
  } else if (downloaded.length > 1) {
    const listLines = downloaded.map((a, idx) => `- #${idx + 1} (${a.fileType}): ${a.localPath}`).join("\n");
    const note = `[Telegram album (${downloaded.length} files) saved locally — inspect with read_file:]\n${listLines}`;
    prompt = prompt ? `${prompt}\n\n${note}` : note;
  }

  return { text, prompt, downloaded, attachment, skippedOrErrors };
}

/**
 * Record an inbound Telegram item in Capture Inbox for 1-click attach in the Side Panel.
 */
export function recordInboxItem(dataDir, msg, route, text, extraParts, downloaded, attachment) {
  const inboxItem = {
    id: `in_${msg.chat.id}_${msg.message_id || Date.now()}`,
    chatId: String(msg.chat.id),
    threadId: msg.message_thread_id != null ? Number(msg.message_thread_id) : null,
    routeId: route.id,
    routeLabel: route.label,
    fromName: msg.from?.username ? `@${msg.from.username}` : msg.from?.first_name || "Admin",
    text: text || extraParts.join(" ") || "",
    attachment: attachment?.localPath
      ? {
          fileType: downloaded.length > 1 ? `album (${downloaded.length})` : attachment.fileType,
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

  return inboxItem;
}

/**
 * Process non-command inbound messages: route modes, mention filtering, rich media & albums,
 * Capture Inbox recording, Reply-to-Route resolution, and agent dispatch.
 */
export async function handleInboundMessageDispatch(dataDir, config, update, msg, route, initialText) {
  let text = initialText;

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

  // Optional guard when user disabled incoming voice/audio/video_note input
  if ((msg.voice || msg.audio || msg.video_note) && config.events.acceptIncomingVoice === false && !text) {
    recordLocalCommandStat(dataDir);
    await sendMessage(config.botToken, {
      chatId: msg.chat.id,
      threadId: msg.message_thread_id,
      replyToMessageId: msg.message_id,
      text: "🔇 Incoming voice &amp; video-circle messages are turned off in settings. Send text or re-enable in <b>Bridge for Telegram → Events</b>.",
      replyMarkup: buildInlineKeyboard([[{ text: "🎙 Voice Settings", callback_data: "act:voice" }]]),
    });
    return { handled: true, ignored: "incoming_voice_disabled" };
  }

  // Extract non-file Telegram rich message payloads & download attachments/albums
  const extraParts = extractRichPayloadParts(msg);
  const { text: finalText, prompt, downloaded, attachment, skippedOrErrors } = await assembleInboundMediaPrompt(
    dataDir,
    config,
    msg,
    update,
    text,
    extraParts
  );

  if (skippedOrErrors.length > 0) {
    await sendMessage(config.botToken, {
      chatId: msg.chat.id,
      threadId: msg.message_thread_id,
      text: `⚠️ Attachment notice: <code>${escapeHtml(skippedOrErrors.join("; "))}</code>`,
    });
    if (!prompt) return { handled: true };
  }

  if (!prompt) return { handled: false };

  // Record in Capture Inbox so user can 1-click Attach-to-Prompt in Antigravity Side Panel!
  const inboxItem = recordInboxItem(dataDir, msg, route, finalText, extraParts, downloaded, attachment);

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
      summary: (finalText || attachment?.fileType || "Captured item").slice(0, 120),
      tokens: 0,
    });
    return { handled: true, captured: true };
  }

  // Reply-to-Route: if replying to a prior bot message, route to THAT exact conversation!
  let effectiveRoute = route;
  let replyMappedConv = false;
  const replyId = msg.reply_to_message?.message_id;
  if (replyId) {
    const state = loadState(dataDir);
    const mapped = state.messageMap[`${msg.chat.id}:${replyId}`];
    if (mapped?.conversationId) {
      effectiveRoute = { ...route, conversationId: mapped.conversationId };
      replyMappedConv = true;
    }
  }

  const freshCfg = loadConfig(dataDir);
  const forum = getForumContext(freshCfg, msg, route);
  const isVoiceInput =
    attachment?.fileType === "voice" ||
    attachment?.fileType === "audio" ||
    attachment?.fileType === "video_note";

  // Forum Topic Hub: sending a new message in #General auto-creates a dedicated Topic
  // named after the prompt and launches a fresh 1:1 Antigravity conversation inside it!
  if (forum.enabled && forum.isGeneral && route.mode === "interactive" && !replyMappedConv) {
    const topicTitle = (finalText || attachment?.fileName || "New Antigravity Chat").split("\n")[0].slice(0, 64);
    const created = await createTopicRouteForNewChat(dataDir, freshCfg, {
      chatId: String(msg.chat.id),
      groupTitle: forum.groupTitle,
      chatUsername: forum.chatUsername,
      topicTitle,
      model: route.model,
      voiceMode: route.voiceMode,
      projectId: route.projectId || "",
      projectName: route.projectName || "",
    });
    if (!created.ok) {
      await sendMessage(freshCfg.botToken, {
        chatId: msg.chat.id,
        threadId: normalizeForumThreadId(msg),
        replyToMessageId: msg.message_id || null,
        text: `⚠️ Could not auto-create Forum Topic: <code>${escapeHtml(created.error)}</code>`,
      });
      return { ok: false, error: created.error };
    }

    const projBadge = route.projectName ? ` in <b>📁 ${escapeHtml(route.projectName)}</b>` : "";
    await sendMessage(freshCfg.botToken, {
      chatId: msg.chat.id,
      threadId: normalizeForumThreadId(msg),
      replyToMessageId: msg.message_id || null,
      text: `✨ Opened topic <b>#${escapeHtml(created.topicName)}</b>${projBadge}`,
      replyMarkup: created.topicUrl
        ? buildInlineKeyboard([[{ text: `↗️ Open #${created.topicName.slice(0, 28)}`, url: created.topicUrl }]])
        : null,
    });

    const dispatched = await dispatchPromptToAgent(
      dataDir,
      loadConfig(dataDir),
      created.route,
      { ...msg, message_id: null, message_thread_id: created.threadId },
      prompt,
      { customTitle: created.topicName, isVoiceInput }
    );
    return { ...dispatched, spawnedTopicId: created.threadId, topicName: created.topicName };
  }

  // Dispatch to Antigravity conversation (0 polling tokens!)
  return dispatchPromptToAgent(dataDir, freshCfg, effectiveRoute, msg, prompt, {
    isVoiceInput,
  });
}
