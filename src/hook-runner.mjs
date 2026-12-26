#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { escapeHtml, splitMarkdownForTelegram } from "./core/formatter.mjs";
import { resolveDataDir } from "./core/paths.mjs";
import { analyzeAssistantReply, buildDeckKeyboard } from "./core/smart-ui.mjs";
import {
  appendEvent,
  findRouteForConversation,
  getPrimaryAdminChat,
  isConfigured,
  isQuietHours,
  loadConfig,
  loadState,
  resolveEffectiveVoiceMode,
  updateState,
} from "./core/store.mjs";
import {
  deleteMessage,
  editMessageText,
  sendChatAction,
  sendMedia,
  sendMessage,
} from "./core/telegram-api.mjs";
import { extractLastAssistantTurn } from "./core/transcript.mjs";
import { stripMarkdownForSpeech, synthesizeSpeech } from "./core/tts.mjs";

const HOOK_TOKENS_SAVED = 2400;

async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function outputJson(obj = {}) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function friendlyToolLabel(toolName, args) {
  const map = {
    run_command: "Running command",
    edit_file: "Editing file",
    write_file: "Writing file",
    read_file: "Reading file",
    search_web: "Searching web",
    invoke_subagent: "Running subagent",
    call_mcp_tool: "Calling MCP tool",
  };
  const label = map[toolName] || `Running ${toolName || "tool"}`;
  if (toolName === "run_command" && args?.toolSummary) {
    return `⚙️ ${args.toolSummary}`;
  }
  if ((toolName === "edit_file" || toolName === "write_file" || toolName === "read_file") && args?.Path) {
    return `📝 ${label}: ${path.basename(args.Path)}`;
  }
  return `⚙️ ${label}...`;
}

async function handleSessionStart(dataDir, payload) {
  const convId = payload.conversationId;
  if (!convId) return {};

  const config = loadConfig(dataDir);
  const cwd = payload.cwd || payload.workspacePaths?.[0] || "";
  const titleGuess = cwd ? path.basename(cwd) : `Session ${convId.slice(0, 8)}`;

  updateState(dataDir, (s) => {
    const prev = s.sessions[convId] || {};
    s.sessions[convId] = {
      ...prev,
      id: convId,
      title: prev.title || titleGuess,
      cwd,
      workspacePaths: payload.workspacePaths || prev.workspacePaths || [],
      modelName: payload.modelName || prev.modelName || "",
      status: "active",
      lastActiveAt: new Date().toISOString(),
    };
    return s;
  });

  // Zero token overhead for non-Telegram conversations!
  const route = findRouteForConversation(config, convId);
  if (!route || !config.enabled) return {};

  // Only inject a tiny 1-line hint when this conversation IS explicitly bound to Telegram
  const voiceMode = resolveEffectiveVoiceMode(config, route);
  const voiceHint =
    voiceMode === "off"
      ? " Voice replies are OFF (text-only — do not call telegram_send with ttsText unless explicitly asked)."
      : "";
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: `[Telegram Bridge] Linked to "${route.label}". Your final reply auto-delivers to Telegram on turn end (no tool call needed).${voiceHint}`,
        },
      },
    ],
  };
}

async function handlePreToolUse(dataDir, payload) {
  const convId = payload.conversationId;
  if (!convId) return {};

  const config = loadConfig(dataDir);
  if (!config.enabled || !isConfigured(config) || !config.events.liveProgress) return {};

  const state = loadState(dataDir);
  const session = state.sessions[convId];
  if (!session?.progressMessageId || !session.progressChatId) return {};

  const throttleMs = config.events.progressThrottleMs || 3000;
  if (Date.now() - (session.lastProgressAt || 0) < throttleMs) {
    return {};
  }

  const label = friendlyToolLabel(payload.toolCall?.name, payload.toolCall?.args);
  await editMessageText(config.botToken, {
    chatId: session.progressChatId,
    messageId: session.progressMessageId,
    text: `<i>${escapeHtml(label)}</i>`,
  });

  updateState(dataDir, (s) => {
    if (s.sessions[convId]) {
      s.sessions[convId].lastProgressAt = Date.now();
      s.sessions[convId].status = "running";
    }
    return s;
  });

  return {};
}

async function handlePostToolUse(dataDir, payload) {
  // Fast exit on success (99% of calls take <5ms!)
  if (!payload.error) return {};

  const config = loadConfig(dataDir);
  if (!config.enabled || !isConfigured(config) || !config.events.errorAlerts) return {};

  const convId = payload.conversationId;
  const route = findRouteForConversation(config, convId);
  if (!route && !config.events.notifyAllErrors) return {};

  const target = route
    ? { chatId: route.chatId, threadId: route.threadId }
    : getPrimaryAdminChat(config);
  if (!target) return {};

  const toolName = payload.toolCall?.name || "tool";
  const errSnippet = String(payload.error).slice(0, 300);
  const silent = isQuietHours(config);

  await sendMessage(config.botToken, {
    chatId: target.chatId,
    threadId: target.threadId,
    disableNotification: silent,
    text: `🟡 <b>Tool error</b> in <code>${escapeHtml(toolName)}</code>\n<pre>${escapeHtml(errSnippet)}</pre>`,
  });

  appendEvent(dataDir, {
    kind: "tool_error_alert",
    direction: "out",
    chatId: target.chatId,
    threadId: target.threadId,
    conversationId: convId,
    summary: `${toolName}: ${errSnippet.slice(0, 100)}`,
    tokens: 0,
  });

  return {};
}

async function handleStop(dataDir, payload) {
  const convId = payload.conversationId;
  if (!convId) return {};

  const config = loadConfig(dataDir);
  const state = loadState(dataDir);
  const session = state.sessions[convId] || {};

  // Always update session status & title on disk so Dashboard stays fresh
  updateState(dataDir, (s) => {
    const prev = s.sessions[convId] || { id: convId };
    s.sessions[convId] = {
      ...prev,
      id: convId,
      cwd: payload.cwd || prev.cwd || "",
      modelName: payload.modelName || prev.modelName || "",
      status: payload.terminationReason === "ERROR" ? "error" : "idle",
      lastActiveAt: new Date().toISOString(),
    };
    return s;
  });

  if (!config.enabled || !isConfigured(config)) return {};

  // Skip user-canceled turns quietly (clean up progress pill if present)
  if (payload.terminationReason === "USER_CANCELED") {
    if (session.progressMessageId && session.progressChatId) {
      await deleteMessage(config.botToken, {
        chatId: session.progressChatId,
        messageId: session.progressMessageId,
      });
      updateState(dataDir, (s) => {
        if (s.sessions[convId]) s.sessions[convId].progressMessageId = null;
        return s;
      });
    }
    return {};
  }

  const route = findRouteForConversation(config, convId);
  const isError = payload.terminationReason === "ERROR" || Boolean(payload.error);

  const shouldDeliver =
    (route && route.autoReply !== false && config.events.autoReplyOnStop) ||
    (!route && isError && config.events.notifyAllErrors) ||
    (!route && !isError && config.events.notifyAllCompletions);

  if (!shouldDeliver) return {};

  const target = route
    ? { chatId: String(route.chatId), threadId: route.threadId ?? null }
    : getPrimaryAdminChat(config);
  if (!target) return {};

  const turn = extractLastAssistantTurn(payload.transcriptPath);

  // Deduplicate if this exact step was already delivered
  if (turn?.stepIndex != null && session.lastRepliedStep === turn.stepIndex && !isError) {
    return {};
  }

  let chunks = [];
  let rawMarkdown = "";
  if (isError) {
    const errDetail = payload.error || turn?.error || payload.terminationReason || "Execution error";
    chunks = [
      `🔴 <b>Agent stopped (${escapeHtml(payload.terminationReason || "ERROR")})</b>\n` +
        `<pre>${escapeHtml(String(errDetail).slice(0, 1200))}</pre>`,
    ];
  } else if (turn?.content) {
    const header = !route && session.title ? `**✅ ${session.title}**\n\n` : "";
    rawMarkdown = `${header}${turn.content}`;
    chunks = splitMarkdownForTelegram(rawMarkdown);
  } else if (session.progressMessageId) {
    chunks = ["✅ Done."];
  } else {
    return {};
  }

  const cwd = payload.cwd || session.cwd || "";
  const smartEnabled = !isError && config.events.smartActionButtons !== false;
  const paginateEnabled = !isError && config.events.paginatedReplies !== false;
  const smart = smartEnabled && rawMarkdown ? analyzeAssistantReply(rawMarkdown, { hasCwd: Boolean(cwd) }) : null;

  let deck = null;
  let firstMarkup = null;
  if (!isError && ((paginateEnabled && chunks.length > 1) || (smart && smart.kind !== "plain"))) {
    const deckId = crypto.randomBytes(4).toString("hex");
    deck = {
      id: deckId,
      conversationId: convId,
      chatId: target.chatId,
      threadId: target.threadId,
      pages: paginateEnabled ? chunks : [chunks[0]],
      rawMarkdown,
      cwd,
      smart,
      createdAt: new Date().toISOString(),
    };
    firstMarkup = buildDeckKeyboard(deck, 0);
    if (paginateEnabled && chunks.length > 1) {
      // Deliver as a single interactive paginated card instead of flooding N separate messages
      chunks = [chunks[0]];
    }
  }

  const silent = isQuietHours(config) || (!isError && config.events.silentInfo && !route);
  const sentIds = [];
  const voiceMode = resolveEffectiveVoiceMode(config, route);
  const shouldSpeak =
    !isError &&
    Boolean(rawMarkdown) &&
    !session.voiceSentInTurn &&
    (voiceMode === "always" ||
      voiceMode === "only" ||
      (voiceMode === "auto" && Boolean(session.lastInputWasVoice)));

  // In "only" (Voice Bubble Only) mode, deliver a single playable voice bubble with a compact caption instead of long text
  if (shouldSpeak && voiceMode === "only") {
    const spoken = stripMarkdownForSpeech(rawMarkdown, 700);
    if (spoken.length >= 4) {
      await sendChatAction(config.botToken, {
        chatId: target.chatId,
        threadId: target.threadId,
        action: "record_voice",
      }).catch(() => {});
      const synth = await synthesizeSpeech({ text: spoken, config }).catch(() => ({ ok: false }));
      if (synth?.ok && synth.path) {
        try {
          if (session.progressMessageId && session.progressChatId === target.chatId) {
            await deleteMessage(config.botToken, {
              chatId: target.chatId,
              messageId: session.progressMessageId,
            }).catch(() => {});
          }
          const shortCaption = `🎙 ${escapeHtml(spoken.slice(0, 220))}${spoken.length > 220 ? "…" : ""}`;
          const vRes = await sendMedia(config.botToken, synth.sendKind || "voice", {
            chatId: target.chatId,
            filePath: synth.path,
            caption: shortCaption,
            threadId: target.threadId,
            disableNotification: silent,
          });
          if (vRes.ok && vRes.result?.message_id) {
            sentIds.push(vRes.result.message_id);
            chunks = [];
          }
        } finally {
          fs.rmSync(synth.path, { force: true });
        }
      }
    }
  }

  // Replace progress message cleanly when single chunk/card fits, otherwise delete progress & send chunks
  if (chunks.length > 0 && session.progressMessageId && session.progressChatId === target.chatId) {
    if (chunks.length === 1) {
      const edited = await editMessageText(config.botToken, {
        chatId: target.chatId,
        messageId: session.progressMessageId,
        text: chunks[0],
        replyMarkup: firstMarkup,
      });
      if (edited.ok) {
        sentIds.push(session.progressMessageId);
        chunks = [];
      }
    } else {
      await deleteMessage(config.botToken, {
        chatId: target.chatId,
        messageId: session.progressMessageId,
      });
    }
  }

  for (let i = 0; i < chunks.length; i++) {
    const isLast = i === chunks.length - 1;
    const sent = await sendMessage(config.botToken, {
      chatId: target.chatId,
      threadId: target.threadId,
      text: chunks[i],
      disableNotification: silent || i > 0,
      replyToMessageId: i === 0 ? session.replyToMessageId || null : null,
      replyMarkup: isLast ? firstMarkup : null,
    });
    if (sent.ok && sent.result?.message_id) {
      sentIds.push(sent.result.message_id);
    }
  }

  // Zero-token automatic voice reply alongside text ("auto" on voice input, or "always")
  if (shouldSpeak && voiceMode !== "only") {
    const spoken = stripMarkdownForSpeech(rawMarkdown, 650);
    if (spoken.length >= 4) {
      await sendChatAction(config.botToken, {
        chatId: target.chatId,
        threadId: target.threadId,
        action: "record_voice",
      }).catch(() => {});
      const synth = await synthesizeSpeech({ text: spoken, config }).catch(() => ({ ok: false }));
      if (synth?.ok && synth.path) {
        try {
          const vRes = await sendMedia(config.botToken, synth.sendKind || "voice", {
            chatId: target.chatId,
            filePath: synth.path,
            threadId: target.threadId,
            disableNotification: silent,
          });
          if (vRes.ok && vRes.result?.message_id) {
            sentIds.push(vRes.result.message_id);
          }
        } finally {
          fs.rmSync(synth.path, { force: true });
        }
      }
    }
  }

  // Record message IDs -> conversationId for Reply-to-Route (and persist interactive deck if created)
  updateState(dataDir, (s) => {
    if (deck) {
      s.decks[deck.id] = deck;
    }
    s.stats.messagesOut += sentIds.length;
    s.stats.hookDeliveries += 1;
    s.stats.estimatedTokensSaved += HOOK_TOKENS_SAVED;
    const sess = s.sessions[convId] || { id: convId };
    sess.progressMessageId = null;
    sess.replyToMessageId = null;
    sess.lastInputWasVoice = false;
    sess.voiceSentInTurn = false;
    if (turn?.stepIndex != null) sess.lastRepliedStep = turn.stepIndex;
    s.sessions[convId] = sess;
    for (const mid of sentIds) {
      s.messageMap[`${target.chatId}:${mid}`] = {
        conversationId: convId,
        routeId: route?.id || null,
        threadId: target.threadId,
        ts: Date.now(),
      };
    }
    return s;
  });

  appendEvent(dataDir, {
    kind: isError ? "stop_error_delivered" : "stop_reply_delivered",
    direction: "out",
    chatId: target.chatId,
    threadId: target.threadId,
    routeId: route?.id || null,
    conversationId: convId,
    summary: (turn?.content || payload.error || "Delivered").slice(0, 120),
    tokens: 0,
  });

  return {};
}

async function main() {
  const mode = process.argv[2] || "";
  const dataDir = resolveDataDir(process.argv.slice(3), { recordPointer: true });
  const payload = await readStdinJson();

  let result = {};
  if (mode === "session-start") {
    result = await handleSessionStart(dataDir, payload);
  } else if (mode === "pre-tool") {
    result = await handlePreToolUse(dataDir, payload);
  } else if (mode === "post-tool") {
    result = await handlePostToolUse(dataDir, payload);
  } else if (mode === "stop") {
    result = await handleStop(dataDir, payload);
  }

  outputJson(result);
}

main().catch(() => {
  // Always fail open cleanly so hooks never interrupt the agent loop
  outputJson({});
  process.exit(0);
});
