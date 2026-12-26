#!/usr/bin/env node
import path from "node:path";
import { escapeHtml, splitMarkdownForTelegram } from "./core/formatter.mjs";
import { resolveDataDir } from "./core/paths.mjs";
import {
  appendEvent,
  findRouteForConversation,
  getPrimaryAdminChat,
  isConfigured,
  isQuietHours,
  loadConfig,
  loadState,
  updateState,
} from "./core/store.mjs";
import { deleteMessage, editMessageText, sendMessage } from "./core/telegram-api.mjs";
import { extractLastAssistantTurn } from "./core/transcript.mjs";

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
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: `[Telegram Bridge] Linked to "${route.label}". Your final reply auto-delivers to Telegram on turn end (no tool call needed).`,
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
  if (isError) {
    const errDetail = payload.error || turn?.error || payload.terminationReason || "Execution error";
    chunks = [
      `🔴 <b>Agent stopped (${escapeHtml(payload.terminationReason || "ERROR")})</b>\n` +
        `<pre>${escapeHtml(String(errDetail).slice(0, 1200))}</pre>`,
    ];
  } else if (turn?.content) {
    const header = !route && session.title ? `**✅ ${session.title}**\n\n` : "";
    chunks = splitMarkdownForTelegram(`${header}${turn.content}`);
  } else if (session.progressMessageId) {
    chunks = ["✅ Done."];
  } else {
    return {};
  }

  const silent = isQuietHours(config) || (!isError && config.events.silentInfo && !route);
  const sentIds = [];

  // Replace progress message cleanly when single chunk fits, otherwise delete progress & send chunks
  if (session.progressMessageId && session.progressChatId === target.chatId) {
    if (chunks.length === 1) {
      const edited = await editMessageText(config.botToken, {
        chatId: target.chatId,
        messageId: session.progressMessageId,
        text: chunks[0],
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
    const sent = await sendMessage(config.botToken, {
      chatId: target.chatId,
      threadId: target.threadId,
      text: chunks[i],
      disableNotification: silent || i > 0,
      replyToMessageId: i === 0 ? session.replyToMessageId || null : null,
    });
    if (sent.ok && sent.result?.message_id) {
      sentIds.push(sent.result.message_id);
    }
  }

  // Record message IDs -> conversationId for Reply-to-Route!
  updateState(dataDir, (s) => {
    s.stats.messagesOut += sentIds.length;
    s.stats.hookDeliveries += 1;
    s.stats.estimatedTokensSaved += HOOK_TOKENS_SAVED;
    const sess = s.sessions[convId] || { id: convId };
    sess.progressMessageId = null;
    sess.replyToMessageId = null;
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
