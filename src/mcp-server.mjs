#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import {
  DEFAULT_ANTIGRAVITY_MODELS,
  discoverAvailableModels,
  getAgentApiDiagnostics,
  listAntigravityConversations,
} from "./core/agentapi.mjs";
import {
  escapeHtml,
  formatWithLevel,
  splitMarkdownForTelegram,
} from "./core/formatter.mjs";
import { resolveDataDir } from "./core/paths.mjs";
import {
  MAX_WEBAPP_URL_LEN,
  buildViewerUrl,
  collectWorkspaceGitDiff,
  parseUnifiedDiffFiles,
  renderWidgetTelegramPreview,
} from "./core/smart-ui.mjs";
import { BOT_COMMANDS, processTelegramUpdate } from "./core/router.mjs";
import {
  acquirePollerLock,
  appendEvent,
  createRouteId,
  detectLegacyEnv,
  findRouteForConversation,
  generatePairingCode,
  getPrimaryAdminChat,
  isConfigured,
  isQuietHours,
  loadConfig,
  loadState,
  readEvents,
  readPollerLock,
  releasePollerLock,
  sanitizeConfigForUi,
  updateConfig,
  updateState,
} from "./core/store.mjs";
import {
  buildInlineKeyboard,
  createForumTopic,
  getMe,
  getUpdates,
  sendBufferDocument,
  sendChatAction,
  sendMedia,
  sendMessage,
  setMyCommands,
} from "./core/telegram-api.mjs";
import { ensureVoiceOggOpus, synthesizeSpeech } from "./core/tts.mjs";
import { DASHBOARD_HTML, STATUS_CARD_HTML, VIEWER_HTML } from "./ui/generated-html.mjs";

const DASHBOARD_URI = "ui://telegram-bridge/dashboard.html";
const CARD_URI = "ui://telegram-bridge/status-card.html";

const dataDir = resolveDataDir(process.argv.slice(2), { recordPointer: true });
let modelRefreshInFlight = false;
let commandsSyncedOnce = false;

function triggerBackgroundModelDiscovery(force = false) {
  if (modelRefreshInFlight) return;
  const state = loadState(dataDir);
  const ageMs = state.modelsUpdatedAt ? Date.now() - Date.parse(state.modelsUpdatedAt) : Infinity;
  if (!force && state.availableModels?.length > 1 && ageMs < 6 * 3600 * 1000) return;

  modelRefreshInFlight = true;
  discoverAvailableModels()
    .then((models) => {
      if (models && models.length > 1) {
        updateState(dataDir, (s) => {
          s.availableModels = models;
          s.modelsUpdatedAt = new Date().toISOString();
          return s;
        });
      }
    })
    .catch(() => {})
    .finally(() => {
      modelRefreshInFlight = false;
    });
}

/**
 * Blocks accidental or prompt-injected exfiltration of sensitive credentials/keys via telegram_send(mediaPath).
 */
export function isBlockedMediaPath(filePath, pluginDataDir = dataDir) {
  const resolved = path.resolve(String(filePath || ""));
  const home = os.homedir();
  const base = path.basename(resolved).toLowerCase();

  if (resolved.startsWith(path.resolve(pluginDataDir) + path.sep) && base === "config.json") {
    return "Refusing to send Telegram Bridge config.json (contains bot token).";
  }

  const blockedPrefixes = [
    path.join(home, ".ssh"),
    path.join(home, ".aws"),
    path.join(home, ".gnupg"),
    path.join(home, ".kube"),
    path.join(home, ".gemini", "config", "config.json"),
  ];
  for (const prefix of blockedPrefixes) {
    const norm = path.resolve(prefix);
    if (resolved === norm || resolved.startsWith(norm + path.sep)) {
      return `Refusing to send sensitive credential path (${path.basename(norm)}).`;
    }
  }

  const blockedBasenames = new Set([".env", ".netrc", ".npmrc", ".pypirc", "id_rsa", "id_ed25519", "credentials.json"]);
  if (blockedBasenames.has(base) || base.startsWith(".env.") || /\.(pem|key|p12|pfx)$/i.test(base)) {
    return `Refusing to send sensitive file (${base}).`;
  }

  return null;
}

function loadHtml(envOverrideKey, fallbackHtml) {
  const overridePath = process.env[envOverrideKey];
  if (overridePath && fs.existsSync(overridePath)) {
    try {
      return fs.readFileSync(overridePath, "utf8");
    } catch {
      // fall through
    }
  }
  return fallbackHtml;
}

async function buildSnapshot() {
  triggerBackgroundModelDiscovery(false);
  const config = loadConfig(dataDir);
  if (config.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
    commandsSyncedOnce = true;
    setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
  }
  const state = loadState(dataDir);
  const lock = readPollerLock(dataDir);
  const events = readEvents(dataDir, 60);
  const legacyEnv = !config.botToken ? detectLegacyEnv(process.cwd()) : null;

  // Merge stored hook sessions with live ConversationService sessions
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
  const live = await listAntigravityConversations({ pageSize: 20 });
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
  const sessions = Array.from(byId.values()).sort((a, b) =>
    String(b.lastActiveAt).localeCompare(String(a.lastActiveAt))
  );

  const pairingActive = Boolean(
    state.pairing && Date.now() < Date.parse(state.pairing.expiresAt || 0)
  );
  const pairingDeepLink =
    pairingActive && config.botInfo?.username
      ? `https://t.me/${config.botInfo.username}?start=pair_${state.pairing.code}`
      : null;

  return {
    version: "2.3.1",
    configured: isConfigured(config),
    availableModels:
      state.availableModels && state.availableModels.length > 1
        ? state.availableModels
        : DEFAULT_ANTIGRAVITY_MODELS,
    config: sanitizeConfigForUi(config),
    daemon: {
      ...state.daemon,
      pollerAlive: Boolean(lock?.alive),
      pollerOwner: lock?.alive ? lock.owner : null,
    },
    pairing: pairingActive
      ? {
          code: state.pairing.code,
          expiresAt: state.pairing.expiresAt,
          deepLink: pairingDeepLink,
        }
      : null,
    stats: state.stats,
    sessions,
    inbox: state.inbox || [],
    pendingAsks: Object.values(state.pendingAsks || {})
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 20),
    events,
    legacyEnv: legacyEnv
      ? {
          envPath: legacyEnv.envPath,
          adminCount: legacyEnv.adminIds.length,
          hasThreadId: legacyEnv.threadId != null,
        }
      : null,
    diagnostics: {
      dataDir,
      currentConversationId: process.env.ANTIGRAVITY_CONVERSATION_ID || null,
      ...getAgentApiDiagnostics(),
    },
  };
}

/**
 * Single non-blocking poll tick used during 1-tap pairing or CLI fallback when Sidecar isn't holding the lock.
 */
async function pollUpdatesOnceIfUnowned(timeoutSec = 1) {
  const config = loadConfig(dataDir);
  if (config.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
    commandsSyncedOnce = true;
    setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
  }
  if (!config.botToken) return { polled: false, reason: "no_token" };

  const existingLock = readPollerLock(dataDir);
  if (existingLock?.alive && existingLock.owner === "sidecar") {
    return { polled: false, reason: "sidecar_active" };
  }

  if (!acquirePollerLock(dataDir, "mcp-fallback")) {
    return { polled: false, reason: "locked" };
  }

  try {
    const state = loadState(dataDir);
    const res = await getUpdates(config.botToken, {
      offset: state.offset || 0,
      timeout: timeoutSec,
    });
    if (!res.ok) return { polled: false, error: res.error };

    const updates = Array.isArray(res.result) ? res.result : [];
    if (updates.length > 0) {
      const maxId = Math.max(...updates.map((u) => u.update_id));
      updateState(dataDir, (s) => {
        s.offset = Math.max(s.offset || 0, maxId + 1);
        return s;
      });
      for (const u of updates) {
        await processTelegramUpdate(dataDir, u);
      }
    }
    return { polled: true, count: updates.length };
  } finally {
    releasePollerLock(dataDir);
  }
}

function resolveTargetRoute(config, { routeId, chatId, threadId }) {
  if (chatId) {
    return {
      chatId: String(chatId),
      threadId: threadId != null ? Number(threadId) : null,
      label: `Chat ${chatId}`,
      routeId: null,
    };
  }
  if (routeId) {
    const found = config.routes.find((r) => r.id === routeId);
    if (found) {
      return {
        chatId: String(found.chatId),
        threadId: found.threadId ?? null,
        label: found.label,
        routeId: found.id,
      };
    }
  }
  const convId = process.env.ANTIGRAVITY_CONVERSATION_ID;
  if (convId) {
    const bound = findRouteForConversation(config, convId);
    if (bound) {
      return {
        chatId: String(bound.chatId),
        threadId: bound.threadId ?? null,
        label: bound.label,
        routeId: bound.id,
      };
    }
  }
  const primary = getPrimaryAdminChat(config);
  if (primary) {
    return {
      chatId: primary.chatId,
      threadId: primary.threadId,
      label: "Primary Admin",
      routeId: null,
    };
  }
  return null;
}

const server = new McpServer({
  name: "telegram-bridge",
  version: "2.3.1",
});

// ---------------------------------------------------------------------------
// UI Resources (MCP Apps)
// ---------------------------------------------------------------------------

registerAppResource(
  server,
  "Telegram Bridge Dashboard",
  DASHBOARD_URI,
  {
    description: "Interactive setup wizard, multi-chat & forum topic router, capture inbox, hook controls, and live event feed.",
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => ({
    contents: [
      {
        uri: DASHBOARD_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: loadHtml("TG_BRIDGE_DEV_DASHBOARD_HTML", DASHBOARD_HTML),
        _meta: {
          ui: { prefersBorder: false },
        },
      },
    ],
  })
);

registerAppResource(
  server,
  "Telegram Delivery Card",
  CARD_URI,
  {
    description: "Compact inline status card for sent Telegram notifications and interactive decision prompts.",
    _meta: {
      ui: { prefersBorder: false },
      "com.google.antigravity/ui": { scrollable: false },
    },
  },
  async () => ({
    contents: [
      {
        uri: CARD_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: loadHtml("TG_BRIDGE_DEV_CARD_HTML", STATUS_CARD_HTML),
        _meta: {
          ui: { prefersBorder: false },
          "com.google.antigravity/ui": { scrollable: false },
        },
      },
    ],
  })
);

// ---------------------------------------------------------------------------
// Model-Visible Tool 1: open_dashboard (Aux Pane + Full-Page Global Sidebar)
// ---------------------------------------------------------------------------

registerAppTool(
  server,
  "open_dashboard",
  {
    title: "Bridge for Telegram",
    description:
      "Open the Bridge for Telegram dashboard (setup wizard, 1-tap pairing, capture inbox, multi-chat/topic routes, event hooks, and live feed).",
    inputSchema: z.object({
      tab: z
        .enum(["overview", "inbox", "routes", "events", "feed"])
        .optional()
        .describe("Optional initial dashboard tab."),
    }),
    _meta: {
      ui: { resourceUri: DASHBOARD_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          {
            type: "aux_pane",
            title: "Bridge for Telegram",
            tabKey: "resourceUri",
            hideFloatingComposer: true,
          },
          {
            type: "global",
            title: "Bridge for Telegram",
          },
        ],
      },
    },
  },
  async (args = {}) => {
    const snapshot = await buildSnapshot();
    const summary = snapshot.configured
      ? `Telegram Bridge active (@${snapshot.config.botInfo?.username || "bot"}): ${snapshot.config.routes.length} route(s), ${snapshot.inbox.length} inbox item(s), ~${snapshot.stats.estimatedTokensSaved} tokens saved.`
      : "Telegram Bridge is not configured yet. Complete the 2-step setup wizard in the Telegram Bridge dashboard.";
    return {
      content: [{ type: "text", text: summary }],
      structuredContent: {
        initialTab: args?.tab || (snapshot.configured ? "overview" : "overview"),
        snapshot,
      },
    };
  }
);

// ---------------------------------------------------------------------------
// Model-Visible Tool 2: telegram_send (Inline Card + Multi-Route + Media)
// ---------------------------------------------------------------------------

registerAppTool(
  server,
  "telegram_send",
  {
    title: "Send Telegram Message",
    description:
      "Proactively push a message, synthesized voice reply (TTS), audio/video/photo/document file, or alert to Telegram. Bound conversations auto-reply on turn end via hooks; use this for voice synthesis, media files, mid-task alerts, or specific channels/topics.",
    inputSchema: z.object({
      text: z.string().optional().describe("Markdown or plain message/caption text (auto-formatted & split safely)."),
      ttsText: z
        .string()
        .optional()
        .describe(
          "Verbatim spoken transcript to synthesize into a playable Telegram voice bubble (.ogg Opus via Gemini 3.8 Flash TTS or local neural TTS)."
        ),
      ttsVoice: z
        .string()
        .optional()
        .describe("Optional TTS voice (e.g. 'Kore', 'Charon', 'Puck', 'Algenib', 'Milena', 'Samantha', or 'voice_...')."),
      ttsStyle: z
        .string()
        .optional()
        .describe("Optional Gemini 3.8 TTS delivery style cue (e.g. 'warm and concise')."),
      level: z.enum(["none", "info", "success", "warning", "critical"]).optional().default("info"),
      routeId: z.string().optional().describe("Target route ID from telegram_routes."),
      chatId: z.string().optional().describe("Explicit Telegram chat ID override."),
      threadId: z.number().int().optional().describe("Explicit Forum Topic message_thread_id."),
      buttons: z
        .array(
          z.array(
            z.object({
              text: z.string(),
              callback_data: z.string().optional(),
              url: z.string().optional(),
            })
          )
        )
        .optional()
        .describe("Optional inline keyboard rows."),
      mediaPath: z
        .string()
        .optional()
        .describe("Absolute path to a voice (.ogg/.wav/.mp3), audio, video, photo, or document file to send."),
      mediaType: z
        .enum(["photo", "document", "voice", "audio", "video", "video_note"])
        .optional()
        .default("document"),
      silent: z.boolean().optional().describe("Disable notification sound."),
    }),
    _meta: {
      ui: { resourceUri: CARD_URI },
    },
  },
  async (args) => {
    const config = loadConfig(dataDir);
  if (config.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
    commandsSyncedOnce = true;
    setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
  }
    if (!isConfigured(config)) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Telegram Bridge is not configured. Open the Telegram Bridge dashboard to pair your bot in 20 seconds.",
          },
        ],
        structuredContent: { ok: false, unconfigured: true },
      };
    }

    const target = resolveTargetRoute(config, args);
    if (!target) {
      return {
        isError: true,
        content: [{ type: "text", text: "No Telegram route or admin chat found." }],
        structuredContent: { ok: false, error: "No route configured" },
      };
    }

    const level = args.level || "info";
    const silent =
      args.silent ?? (isQuietHours(config) || (level === "info" && config.events.silentInfo));

    let sentIds = [];
    let error = null;
    let sentVoiceOrAudio = false;
    let ttsEngineUsed = null;

    if (args.ttsText) {
      await sendChatAction(config.botToken, {
        chatId: target.chatId,
        threadId: target.threadId,
        action: "record_voice",
      }).catch(() => {});

      const synth = await synthesizeSpeech({
        text: args.ttsText,
        voice: args.ttsVoice || config.tts?.voice || "auto",
        style: args.ttsStyle || "",
        config,
      });

      if (!synth.ok || !synth.path) {
        error = synth.error || "Speech synthesis failed";
      } else {
        ttsEngineUsed = synth.engine || "tts";
        try {
          const caption = args.text ? formatWithLevel(args.text, level) : "";
          const res = await sendMedia(config.botToken, synth.sendKind || "voice", {
            chatId: target.chatId,
            filePath: synth.path,
            caption,
            threadId: target.threadId,
            disableNotification: silent,
          });
          if (res.ok && res.result?.message_id) {
            sentIds.push(res.result.message_id);
            sentVoiceOrAudio = true;
          } else {
            error = res.error || "Voice upload failed";
          }
        } finally {
          fs.rmSync(synth.path, { force: true });
        }
      }
    } else if (args.mediaPath) {
      const blockedReason = isBlockedMediaPath(args.mediaPath, dataDir);
      if (blockedReason) {
        return {
          isError: true,
          content: [{ type: "text", text: blockedReason }],
          structuredContent: { kind: "send", ok: false, error: blockedReason },
        };
      }
      const caption = args.text ? formatWithLevel(args.text, level) : "";
      const requestedKind = args.mediaType || "document";
      let uploadPath = args.mediaPath;
      let uploadKind = requestedKind;
      let tempOgg = null;

      // Auto-transcode WAV/MP3/AIFF/M4A to 48 kHz Ogg Opus when sending as Telegram Voice bubble
      if (requestedKind === "voice" && fs.existsSync(args.mediaPath)) {
        const conv = await ensureVoiceOggOpus(args.mediaPath);
        uploadPath = conv.path;
        uploadKind = conv.sendKind;
        if (conv.isTemp) tempOgg = conv.path;
      }

      try {
        const res = await sendMedia(config.botToken, uploadKind, {
          chatId: target.chatId,
          filePath: uploadPath,
          caption,
          threadId: target.threadId,
          disableNotification: silent,
        });
        if (res.ok && res.result?.message_id) {
          sentIds.push(res.result.message_id);
          if (uploadKind === "voice" || uploadKind === "audio") {
            sentVoiceOrAudio = true;
          }
        } else {
          error = res.error || "Media upload failed";
        }
      } finally {
        if (tempOgg) fs.rmSync(tempOgg, { force: true });
      }
    } else if (args.text) {
      const chunks = splitMarkdownForTelegram(formatWithLevel(args.text, level));
      const markup = args.buttons ? buildInlineKeyboard(args.buttons) : null;
      for (let i = 0; i < chunks.length; i++) {
        const res = await sendMessage(config.botToken, {
          chatId: target.chatId,
          threadId: target.threadId,
          text: chunks[i],
          disableNotification: silent || i > 0,
          replyMarkup: i === chunks.length - 1 ? markup : null,
        });
        if (res.ok && res.result?.message_id) {
          sentIds.push(res.result.message_id);
        } else {
          error = res.error || "Send failed";
          break;
        }
      }
    } else {
      return {
        isError: true,
        content: [{ type: "text", text: "Provide text, ttsText, or mediaPath." }],
      };
    }

    const convId = process.env.ANTIGRAVITY_CONVERSATION_ID || null;
    if (sentIds.length > 0) {
      updateState(dataDir, (s) => {
        s.stats.messagesOut += sentIds.length;
        if (convId) {
          if (sentVoiceOrAudio && s.sessions[convId]) {
            s.sessions[convId].voiceSentInTurn = true;
          }
          for (const mid of sentIds) {
            s.messageMap[`${target.chatId}:${mid}`] = {
              conversationId: convId,
              routeId: target.routeId,
              threadId: target.threadId,
              ts: Date.now(),
            };
          }
        }
        return s;
      });
      const previewSummary =
        args.text || (args.ttsText ? `[Voice ${ttsEngineUsed}] ${args.ttsText}` : path.basename(args.mediaPath || ""));
      appendEvent(dataDir, {
        kind: args.ttsText ? "voice_tts_sent" : args.mediaPath ? "media_sent" : "message_sent",
        direction: "out",
        chatId: target.chatId,
        threadId: target.threadId,
        routeId: target.routeId,
        conversationId: convId,
        summary: previewSummary.slice(0, 120),
      });
    }

    const ok = sentIds.length > 0 && !error;
    const outPreview = (
      args.text ||
      (args.ttsText ? `🎤 [${ttsEngineUsed}] ${args.ttsText}` : path.basename(args.mediaPath || ""))
    ).slice(0, 280);
    return {
      isError: !ok,
      content: [
        {
          type: "text",
          text: ok
            ? `Sent to ${target.label}${ttsEngineUsed ? ` via ${ttsEngineUsed}` : ""} (message_id: ${sentIds.join(",")}).`
            : `Telegram send failed: ${error}`,
        },
      ],
      structuredContent: {
        kind: "send",
        ok,
        level,
        targetLabel: target.label,
        chatId: target.chatId,
        threadId: target.threadId,
        messageIds: sentIds,
        preview: outPreview,
        error,
      },
    };
  }
);

// ---------------------------------------------------------------------------
// Model-Visible Tool 3: telegram_ask (Human-in-the-Loop Interactive Decisions)
// ---------------------------------------------------------------------------

registerAppTool(
  server,
  "telegram_ask",
  {
    title: "Ask Decision in Telegram",
    description:
      "Send a human-in-the-loop question with clickable inline buttons to Telegram. Optionally waits up to waitSeconds for the user's tap, or delivers asynchronously back to the conversation.",
    inputSchema: z.object({
      question: z.string().describe("Concise question requiring human judgment or sign-off."),
      options: z
        .array(z.string())
        .min(2)
        .max(6)
        .describe("2–6 short button labels (e.g. ['Approve Deploy', 'Stage Only', 'Cancel'])."),
      routeId: z.string().optional(),
      waitSeconds: z
        .number()
        .int()
        .min(0)
        .max(120)
        .optional()
        .default(0)
        .describe("0 = return immediately (async push back on tap); 1–120 = wait synchronously for button click."),
    }),
    _meta: {
      ui: { resourceUri: CARD_URI },
    },
  },
  async (args) => {
    const config = loadConfig(dataDir);
  if (config.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
    commandsSyncedOnce = true;
    setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
  }
    if (!isConfigured(config)) {
      return {
        isError: true,
        content: [{ type: "text", text: "Telegram Bridge is not configured." }],
        structuredContent: { ok: false, unconfigured: true },
      };
    }

    const target = resolveTargetRoute(config, args);
    if (!target) {
      return { isError: true, content: [{ type: "text", text: "No Telegram route found." }] };
    }

    const askId = crypto.randomBytes(4).toString("hex");
    const convId = process.env.ANTIGRAVITY_CONVERSATION_ID || null;
    const waitSeconds = args.waitSeconds || 0;

    const rows = [];
    for (let i = 0; i < args.options.length; i += 2) {
      const pair = args.options.slice(i, i + 2).map((label, offset) => ({
        text: label,
        callback_data: `ask:${askId}:${i + offset}`,
      }));
      rows.push(pair);
    }

    const sent = await sendMessage(config.botToken, {
      chatId: target.chatId,
      threadId: target.threadId,
      text: `❓ <b>Decision Needed</b>\n\n${escapeHtml(args.question)}`,
      replyMarkup: buildInlineKeyboard(rows),
    });

    if (!sent.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Failed to send decision card: ${sent.error}` }],
        structuredContent: { kind: "ask", ok: false, error: sent.error },
      };
    }

    const askRecord = {
      id: askId,
      chatId: target.chatId,
      threadId: target.threadId,
      targetLabel: target.label,
      conversationId: convId,
      messageId: sent.result?.message_id || null,
      question: args.question,
      options: args.options,
      status: "pending",
      answer: null,
      answeredBy: null,
      asyncForward: waitSeconds === 0,
      createdAt: new Date().toISOString(),
      answeredAt: null,
    };

    updateState(dataDir, (s) => {
      s.pendingAsks[askId] = askRecord;
      s.stats.messagesOut += 1;
      return s;
    });

    appendEvent(dataDir, {
      kind: "decision_asked",
      direction: "out",
      chatId: target.chatId,
      threadId: target.threadId,
      conversationId: convId,
      summary: args.question.slice(0, 120),
    });

    // Optional synchronous wait loop
    if (waitSeconds > 0) {
      const deadline = Date.now() + waitSeconds * 1000;
      while (Date.now() < deadline) {
        await pollUpdatesOnceIfUnowned(2);
        const current = loadState(dataDir).pendingAsks?.[askId];
        if (current?.status === "answered") {
          return {
            content: [
              {
                type: "text",
                text: `User selected: "${current.answer}" (by ${current.answeredBy}).`,
              },
            ],
            structuredContent: { kind: "ask", ok: true, ...current },
          };
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      // Switch to async forward if timed out so late taps still reach the conversation
      updateState(dataDir, (s) => {
        if (s.pendingAsks?.[askId]) s.pendingAsks[askId].asyncForward = true;
        return s;
      });
    }

    return {
      content: [
        {
          type: "text",
          text:
            waitSeconds > 0
              ? `Decision prompt sent to ${target.label} (no response within ${waitSeconds}s — tap will be forwarded asynchronously).`
              : `Decision prompt sent to ${target.label} with ${args.options.length} options (askId: ${askId}). Response will arrive when clicked.`,
        },
      ],
      structuredContent: { kind: "ask", ok: true, ...askRecord },
    };
  }
);

// ---------------------------------------------------------------------------
// Model-Visible Tool 4: telegram_routes (Compact Multi-Chat / Topic Management)
// ---------------------------------------------------------------------------

server.registerTool(
  "telegram_routes",
  {
    title: "Manage Telegram Routes",
    description:
      "List configured Telegram multi-chat/forum topic routes, bind a conversation to a route, or create a new Telegram Forum Topic.",
    inputSchema: z.object({
      action: z.enum(["list", "bind", "create_topic"]).default("list"),
      routeId: z.string().optional().describe("Route ID (for bind)."),
      conversationId: z.string().optional().describe("Conversation ID (defaults to current conversation)."),
      chatId: z.string().optional().describe("Forum supergroup chat ID (for create_topic)."),
      topicName: z.string().optional().describe("Name of the new Telegram Forum Topic."),
    }),
  },
  async (args) => {
    const config = loadConfig(dataDir);
  if (config.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
    commandsSyncedOnce = true;
    setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
  }
    if (args.action === "list") {
      const lines = config.routes.map(
        (r) =>
          `- ${r.id} | ${r.label} | chat:${r.chatId}${r.threadId ? ` topic:${r.threadId}` : ""} | mode:${r.mode} | conv:${r.conversationId ? r.conversationId.slice(0, 8) : "auto"}`
      );
      return {
        content: [
          {
            type: "text",
            text: lines.length
              ? `Telegram routes (${lines.length}):\n${lines.join("\n")}`
              : "No Telegram routes configured yet. Open Telegram Bridge dashboard to pair.",
          },
        ],
      };
    }

    if (args.action === "bind") {
      const convId = args.conversationId || process.env.ANTIGRAVITY_CONVERSATION_ID;
      if (!args.routeId || !convId) {
        return { isError: true, content: [{ type: "text", text: "Both routeId and conversationId are required." }] };
      }
      let updatedLabel = null;
      updateConfig(dataDir, (cfg) => {
        const target = cfg.routes.find((r) => r.id === args.routeId);
        if (target) {
          target.conversationId = convId;
          updatedLabel = target.label;
        }
        return cfg;
      });
      if (!updatedLabel) {
        return { isError: true, content: [{ type: "text", text: `Route ${args.routeId} not found.` }] };
      }
      return {
        content: [{ type: "text", text: `Bound "${updatedLabel}" to conversation ${convId.slice(0, 8)}.` }],
      };
    }

    if (args.action === "create_topic") {
      if (!config.botToken || !args.chatId || !args.topicName) {
        return {
          isError: true,
          content: [{ type: "text", text: "Configured bot, chatId, and topicName are required." }],
        };
      }
      const res = await createForumTopic(config.botToken, {
        chatId: args.chatId,
        name: args.topicName,
      });
      if (!res.ok) {
        return { isError: true, content: [{ type: "text", text: `createForumTopic failed: ${res.error}` }] };
      }
      const threadId = res.result.message_thread_id;
      const newRoute = {
        id: createRouteId(),
        label: `#${args.topicName}`,
        chatId: String(args.chatId),
        threadId,
        chatType: "supergroup",
        mode: "interactive",
        conversationId: args.conversationId || process.env.ANTIGRAVITY_CONVERSATION_ID || null,
        workspacePath: "",
        model: config.defaultModel || "inherit",
        autoReply: true,
        liveProgress: config.events.liveProgress !== false,
        createdAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
      };
      updateConfig(dataDir, (cfg) => {
        cfg.routes.push(newRoute);
        return cfg;
      });
      return {
        content: [
          {
            type: "text",
            text: `Created Telegram Forum Topic "#${args.topicName}" (thread_id: ${threadId}, route: ${newRoute.id}).`,
          },
        ],
      };
    }

    return { content: [{ type: "text", text: "Unknown action." }] };
  }
);

// ---------------------------------------------------------------------------
// Model-Visible Tool 5: telegram_ui (Zero-Server Interactive Telegram Mini App Views)
// ---------------------------------------------------------------------------

registerAppTool(
  server,
  "telegram_ui",
  {
    title: "Send Interactive Telegram UI",
    description:
      "Send a rich interactive UI view (sortable/searchable table, bar chart, syntax-highlighted git diff viewer, filterable cards, or interactive parameter form) that opens natively inside Telegram with zero backend servers.",
    inputSchema: z.object({
      kind: z.enum(["table", "chart", "diff", "cards", "form"]).describe("Interactive widget type."),
      title: z.string().describe("Header title shown on the card and inside the Interactive View."),
      summary: z.string().optional().describe("Optional 1-line subtitle."),
      data: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(
          "Widget data: table={columns:string[], rows:any[][]}; chart={items:{label,value,displayValue?}[]}; diff={patch?:string, files?:{name,additions,deletions,lines}[]}; cards={items:{title,body?,badge?,group?}[]}; form={fields:{name,label?,type?:'text'|'number'|'boolean'|'select',options?:string[],default?:any}[], submitLabel?:string}."
        ),
      gitDiffCwd: z
        .string()
        .optional()
        .describe("For kind='diff': workspace path to collect git diff locally at 0 output tokens."),
      buttonLabel: z.string().optional().default("✨ Open Interactive UI"),
      routeId: z.string().optional(),
      chatId: z.string().optional(),
      threadId: z.number().int().optional(),
      silent: z.boolean().optional(),
    }),
    _meta: {
      ui: { resourceUri: CARD_URI },
    },
  },
  async (args) => {
    const config = loadConfig(dataDir);
  if (config.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
    commandsSyncedOnce = true;
    setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
  }
    if (!isConfigured(config)) {
      return {
        isError: true,
        content: [{ type: "text", text: "Bridge for Telegram is not configured." }],
        structuredContent: { ok: false, unconfigured: true },
      };
    }

    const target = resolveTargetRoute(config, args);
    if (!target) {
      return { isError: true, content: [{ type: "text", text: "No Telegram route found." }] };
    }

    let widgetData = args.data ? { ...args.data } : {};
    let title = args.title;
    let summary = args.summary || "";

    if (args.kind === "diff") {
      if (args.gitDiffCwd) {
        const collected = collectWorkspaceGitDiff(args.gitDiffCwd);
        if (!collected || collected.files.length === 0) {
          return {
            content: [{ type: "text", text: "No git changes found in the specified workspace." }],
            structuredContent: { kind: "send", ok: false, error: "No git diff found" },
          };
        }
        widgetData = { files: collected.files };
        if (!summary) summary = `${collected.label} · ${collected.files.length} file(s)`;
      } else if (typeof widgetData.patch === "string" && !Array.isArray(widgetData.files)) {
        widgetData.files = parseUnifiedDiffFiles(widgetData.patch);
        delete widgetData.patch;
      }
    }

    const convId = process.env.ANTIGRAVITY_CONVERSATION_ID || null;
    let formId = null;
    if (args.kind === "form") {
      formId = crypto.randomBytes(3).toString("hex");
      updateState(dataDir, (s) => {
        s.pendingForms[formId] = {
          id: formId,
          conversationId: convId,
          chatId: target.chatId,
          threadId: target.threadId,
          title,
          fields: Array.isArray(widgetData.fields) ? widgetData.fields : [],
          status: "pending",
          values: null,
          createdAt: new Date().toISOString(),
        };
        return s;
      });
    }

    const payloadObj = {
      v: 1,
      kind: args.kind,
      title,
      summary,
      formId,
      botUsername: config.botInfo?.username || "",
      data: widgetData,
    };

    const previewHtml = renderWidgetTelegramPreview(payloadObj);
    const viewerUrl = buildViewerUrl(payloadObj);
    const silent = args.silent ?? isQuietHours(config);
    // Telegram allows web_app inline buttons only in 1:1 private chats; groups/topics use seamless URL launch
    const isPrivateDm = !String(target.chatId).startsWith("-") && target.threadId == null;

    let res;
    let deliveryMode = "mini_app";

    if (viewerUrl.length <= MAX_WEBAPP_URL_LEN) {
      const btnText = args.buttonLabel || "✨ Open Interactive UI";
      const btn = isPrivateDm ? { text: btnText, web_app: { url: viewerUrl } } : { text: btnText, url: viewerUrl };
      res = await sendMessage(config.botToken, {
        chatId: target.chatId,
        threadId: target.threadId,
        text: previewHtml,
        disableNotification: silent,
        replyMarkup: buildInlineKeyboard([[btn]]),
      });
    } else {
      // Fallback for huge payloads (>7.5 KB compressed): self-contained standalone HTML attachment
      deliveryMode = "standalone_html";
      const safeJson = JSON.stringify(payloadObj).replace(/<\/script>/gi, "<\\/script>");
      const standaloneHtml = VIEWER_HTML.replace(
        "/* __INLINE_PAYLOAD_SLOT__ */",
        () => `window.__INLINE_UI_PAYLOAD__ = ${safeJson};`
      );
      res = await sendBufferDocument(config.botToken, {
        chatId: target.chatId,
        threadId: target.threadId,
        buffer: Buffer.from(standaloneHtml, "utf8"),
        fileName: `${args.kind}_${Date.now()}.html`,
        mimeType: "text/html;charset=utf-8",
        caption: previewHtml,
        disableNotification: silent,
      });
    }

    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Failed to send interactive UI: ${res.error}` }],
        structuredContent: { kind: "send", ok: false, error: res.error },
      };
    }

    const msgId = res.result?.message_id;
    updateState(dataDir, (s) => {
      s.stats.messagesOut += 1;
      if (convId && msgId) {
        s.messageMap[`${target.chatId}:${msgId}`] = {
          conversationId: convId,
          routeId: target.routeId,
          threadId: target.threadId,
          ts: Date.now(),
        };
      }
      return s;
    });

    appendEvent(dataDir, {
      kind: `ui_${args.kind}_sent`,
      direction: "out",
      chatId: target.chatId,
      threadId: target.threadId,
      routeId: target.routeId,
      conversationId: convId,
      summary: `${args.kind.toUpperCase()}: ${title}`,
    });

    return {
      content: [
        {
          type: "text",
          text: `Sent interactive ${args.kind} UI "${title}" to ${target.label} (${deliveryMode}, message_id: ${msgId}).`,
        },
      ],
      structuredContent: {
        kind: "send",
        ok: true,
        targetLabel: target.label,
        chatId: target.chatId,
        threadId: target.threadId,
        messageIds: msgId ? [msgId] : [],
        preview: `[Interactive ${args.kind.toUpperCase()}] ${title}${summary ? ` — ${summary}` : ""}`,
      },
    };
  }
);

// ---------------------------------------------------------------------------
// App-Only Multiplexed Tool: ui_action (Hidden from model — 0 context tokens!)
// ---------------------------------------------------------------------------

registerAppTool(
  server,
  "ui_action",
  {
    title: "Dashboard Action",
    description: "Internal UI controller for the Telegram Bridge MCP App dashboard.",
    inputSchema: z.object({
      action: z.enum([
        "get_snapshot",
        "verify_and_save_token",
        "start_pairing",
        "poll_pairing_once",
        "import_legacy_env",
        "add_admin_manual",
        "remove_admin",
        "send_test_ping",
        "test_voice_tts",
        "toggle_bridge",
        "save_events_config",
        "upsert_route",
        "delete_route",
        "create_forum_topic",
        "quick_send",
        "dismiss_inbox_item",
        "clear_events",
        "reset_bot",
      ]),
      payload: z.record(z.string(), z.unknown()).optional(),
    }),
    _meta: {
      ui: { visibility: ["app"] },
    },
  },
  async ({ action, payload = {} }) => {
    try {
      if (action === "get_snapshot") {
        const snapshot = await buildSnapshot();
        return { content: [{ type: "text", text: "ok" }], structuredContent: { ok: true, snapshot } };
      }

      if (action === "verify_and_save_token") {
        const token = String(payload.token || "").trim();
        if (!token || !token.includes(":")) {
          return {
            content: [{ type: "text", text: "Invalid token format" }],
            structuredContent: { ok: false, error: "Token must look like 123456789:AAH..." },
          };
        }
        const me = await getMe(token);
        if (!me.ok) {
          return {
            content: [{ type: "text", text: me.error || "Invalid token" }],
            structuredContent: { ok: false, error: me.error || "Telegram rejected this token." },
          };
        }
        const botInfo = {
          id: me.result.id,
          username: me.result.username,
          first_name: me.result.first_name,
        };
        const cfg = updateConfig(dataDir, (c) => {
          c.botToken = token;
          c.botInfo = botInfo;
          c.enabled = true;
          c.pollingPaused = false;
          return c;
        });

        await setMyCommands(token, BOT_COMMANDS);

        // Automatically generate a 1-tap pairing link (32-bit entropy + lockout) if no admins exist yet
        if (cfg.admins.length === 0) {
          generatePairingCode(dataDir);
        }

        appendEvent(dataDir, {
          kind: "bot_connected",
          direction: "sys",
          summary: `Connected bot @${botInfo.username}`,
          tokens: 0,
        });

        return {
          content: [{ type: "text", text: `Connected @${botInfo.username}` }],
          structuredContent: { ok: true, botInfo, snapshot: await buildSnapshot() },
        };
      }

      if (action === "start_pairing") {
        const pairing = generatePairingCode(dataDir);
        return {
          content: [{ type: "text", text: `Pairing code ${pairing.code} ready` }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "poll_pairing_once") {
        const pollRes = await pollUpdatesOnceIfUnowned(1);
        return {
          content: [{ type: "text", text: "polled" }],
          structuredContent: { ok: true, pollRes, snapshot: await buildSnapshot() },
        };
      }

      if (action === "import_legacy_env") {
        const found = detectLegacyEnv(process.cwd());
        if (!found) {
          return {
            content: [{ type: "text", text: "No legacy .env found" }],
            structuredContent: { ok: false, error: "No .env with TG_BOT_TOKEN found in workspace." },
          };
        }
        const me = await getMe(found.botToken);
        if (!me.ok) {
          return {
            content: [{ type: "text", text: me.error || "Legacy token invalid" }],
            structuredContent: { ok: false, error: `Token in ${found.envPath} failed getMe: ${me.error}` },
          };
        }
        updateConfig(dataDir, (c) => {
          c.botToken = found.botToken;
          c.botInfo = {
            id: me.result.id,
            username: me.result.username,
            first_name: me.result.first_name,
          };
          c.enabled = true;
          if (found.uploadsDir) c.uploadsDir = found.uploadsDir;
          for (const aid of found.adminIds) {
            if (!c.admins.some((a) => String(a.id) === aid)) {
              c.admins.push({
                id: aid,
                chatId: aid,
                username: "",
                firstName: `Admin ${aid.slice(-4)}`,
                addedAt: new Date().toISOString(),
              });
            }
            if (!c.routes.some((r) => String(r.chatId) === aid && (r.threadId ?? null) === found.threadId)) {
              c.routes.push({
                id: createRouteId(),
                label: found.threadId ? `Imported Topic #${found.threadId}` : `Imported Chat ${aid}`,
                chatId: aid,
                threadId: found.threadId,
                chatType: found.threadId ? "supergroup" : "private",
                mode: "interactive",
                conversationId: null,
                workspacePath: "",
                model: "inherit",
                autoReply: true,
                liveProgress: true,
                createdAt: new Date().toISOString(),
                lastActivityAt: new Date().toISOString(),
              });
            }
          }
          return c;
        });
        await setMyCommands(found.botToken, BOT_COMMANDS);
        appendEvent(dataDir, {
          kind: "legacy_imported",
          direction: "sys",
          summary: `Imported v1 .env (${found.adminIds.length} admin(s))`,
          tokens: 0,
        });
        return {
          content: [{ type: "text", text: "Imported legacy .env" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "add_admin_manual") {
        const rawId = String(payload.adminId || "").trim();
        if (!/^-?\d+$/.test(rawId)) {
          return {
            content: [{ type: "text", text: "Invalid numeric ID" }],
            structuredContent: { ok: false, error: "Telegram User/Chat ID must be numeric." },
          };
        }
        const label = String(payload.label || "").trim() || `Admin ${rawId.slice(-4)}`;
        updateConfig(dataDir, (c) => {
          if (!c.admins.some((a) => String(a.id) === rawId)) {
            c.admins.push({
              id: rawId,
              chatId: rawId,
              username: "",
              firstName: label,
              addedAt: new Date().toISOString(),
            });
          }
          if (!c.routes.some((r) => String(r.chatId) === rawId && r.threadId == null)) {
            c.routes.push({
              id: createRouteId(),
              label,
              chatId: rawId,
              threadId: null,
              chatType: rawId.startsWith("-") ? "group" : "private",
              mode: "interactive",
              conversationId: null,
              workspacePath: "",
              model: c.defaultModel || "inherit",
              autoReply: true,
              liveProgress: c.events.liveProgress !== false,
              createdAt: new Date().toISOString(),
              lastActivityAt: new Date().toISOString(),
            });
          }
          return c;
        });
        return {
          content: [{ type: "text", text: "Added admin" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "remove_admin") {
        const rawId = String(payload.adminId || "");
        updateConfig(dataDir, (c) => {
          c.admins = c.admins.filter((a) => String(a.id) !== rawId);
          return c;
        });
        return {
          content: [{ type: "text", text: "Removed admin" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "send_test_ping") {
        const cfg = loadConfig(dataDir);
        const target = resolveTargetRoute(cfg, { routeId: payload.routeId });
        if (!cfg.botToken || !target) {
          return {
            content: [{ type: "text", text: "Not configured" }],
            structuredContent: { ok: false, error: "Pair at least one Telegram chat first." },
          };
        }
        const res = await sendMessage(cfg.botToken, {
          chatId: target.chatId,
          threadId: target.threadId,
          text:
            `🟢 <b>Telegram Bridge Connected!</b>\n` +
            `Route: <b>${escapeHtml(target.label)}</b>\n` +
            `Event-driven mode active · <code>0 idle tokens</code>`,
        });
        if (!res.ok) {
          return {
            content: [{ type: "text", text: res.error || "Ping failed" }],
            structuredContent: { ok: false, error: res.error },
          };
        }
        appendEvent(dataDir, {
          kind: "test_ping",
          direction: "out",
          chatId: target.chatId,
          threadId: target.threadId,
          summary: `Test ping sent to ${target.label}`,
          tokens: 0,
        });
        return {
          content: [{ type: "text", text: "Test ping sent" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "test_voice_tts") {
        const cfg = loadConfig(dataDir);
        const target = resolveTargetRoute(cfg, { routeId: payload.routeId });
        if (!cfg.botToken || !target) {
          return {
            content: [{ type: "text", text: "Not configured" }],
            structuredContent: { ok: false, error: "Pair at least one Telegram chat first." },
          };
        }
        await sendChatAction(cfg.botToken, {
          chatId: target.chatId,
          threadId: target.threadId,
          action: "record_voice",
        }).catch(() => {});
        const synth = await synthesizeSpeech({
          text: "Проверка голосового синтеза Bridge for Telegram. Звук работает отлично.",
          config: cfg,
        });
        if (!synth.ok || !synth.path) {
          return {
            content: [{ type: "text", text: synth.error || "TTS failed" }],
            structuredContent: { ok: false, error: synth.error || "TTS synthesis failed" },
          };
        }
        let res;
        try {
          res = await sendMedia(cfg.botToken, synth.sendKind || "voice", {
            chatId: target.chatId,
            filePath: synth.path,
            caption: `🎙 <b>Voice Test</b> · <code>${escapeHtml(synth.engine || "tts")}</code>`,
            threadId: target.threadId,
          });
        } finally {
          fs.rmSync(synth.path, { force: true });
        }
        if (!res?.ok) {
          return {
            content: [{ type: "text", text: res?.error || "Voice send failed" }],
            structuredContent: { ok: false, error: res?.error || "Voice send failed" },
          };
        }
        appendEvent(dataDir, {
          kind: "test_voice_tts",
          direction: "out",
          chatId: target.chatId,
          threadId: target.threadId,
          summary: `Voice test (${synth.engine}) sent to ${target.label}`,
          tokens: 0,
        });
        return {
          content: [{ type: "text", text: "Voice test sent" }],
          structuredContent: { ok: true, engine: synth.engine, snapshot: await buildSnapshot() },
        };
      }

      if (action === "toggle_bridge") {
        updateConfig(dataDir, (c) => {
          if (typeof payload.enabled === "boolean") c.enabled = payload.enabled;
          if (typeof payload.pollingPaused === "boolean") c.pollingPaused = payload.pollingPaused;
          return c;
        });
        return {
          content: [{ type: "text", text: "Updated bridge state" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "save_events_config") {
        updateConfig(dataDir, (c) => {
          if (typeof payload.defaultModel === "string") c.defaultModel = payload.defaultModel;
          if (typeof payload.uploadsDir === "string") c.uploadsDir = payload.uploadsDir.trim();
          const ev = payload.events && typeof payload.events === "object" ? payload.events : {};
          if (ev.voiceReplyMode && ["auto", "always", "only", "off"].includes(ev.voiceReplyMode)) {
            ev.voiceReplyOnVoice = ev.voiceReplyMode !== "off";
          } else if (typeof ev.voiceReplyOnVoice === "boolean" && !ev.voiceReplyMode) {
            ev.voiceReplyMode = ev.voiceReplyOnVoice ? "auto" : "off";
          }
          c.events = {
            ...c.events,
            ...ev,
            quietHours: {
              ...c.events.quietHours,
              ...(ev.quietHours || {}),
            },
          };
          if (payload.tts && typeof payload.tts === "object") {
            const nextTts = { ...(c.tts || {}) };
            if (["auto", "gemini", "local"].includes(payload.tts.provider)) {
              nextTts.provider = payload.tts.provider;
            }
            if (typeof payload.tts.voice === "string") {
              nextTts.voice = payload.tts.voice.trim() || "auto";
            }
            if (typeof payload.tts.geminiApiKey === "string" && payload.tts.geminiApiKey.trim()) {
              nextTts.geminiApiKey = payload.tts.geminiApiKey.trim();
            }
            if (payload.tts.clearGeminiKey === true) {
              nextTts.geminiApiKey = "";
            }
            c.tts = nextTts;
          }
          return c;
        });
        appendEvent(dataDir, {
          kind: "config_updated",
          direction: "sys",
          summary: "Event hooks & notification settings updated",
          tokens: 0,
        });
        return {
          content: [{ type: "text", text: "Saved event settings" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "upsert_route") {
        const id = payload.id || createRouteId();
        const chatId = String(payload.chatId || "").trim();
        if (!/^-?\d+$/.test(chatId)) {
          return {
            content: [{ type: "text", text: "Invalid chatId" }],
            structuredContent: { ok: false, error: "Chat ID must be numeric (e.g. 123456789 or -100...)." },
          };
        }
        const threadRaw = payload.threadId;
        const threadId =
          threadRaw !== undefined && threadRaw !== null && String(threadRaw).trim() !== ""
            ? Number(threadRaw)
            : null;
        if (threadId !== null && !Number.isInteger(threadId)) {
          return {
            content: [{ type: "text", text: "Invalid threadId" }],
            structuredContent: { ok: false, error: "Topic / Thread ID must be an integer." },
          };
        }

        updateConfig(dataDir, (c) => {
          const idx = c.routes.findIndex((r) => r.id === id);
          const existing = idx >= 0 ? c.routes[idx] : null;
          const nextRoute = {
            id,
            label: String(payload.label || existing?.label || `Chat ${chatId}`).trim(),
            chatId,
            threadId,
            chatType:
              payload.chatType ||
              existing?.chatType ||
              (chatId.startsWith("-100") ? "supergroup" : chatId.startsWith("-") ? "group" : "private"),
            mode: ["interactive", "capture_only", "notifications_only"].includes(payload.mode)
              ? payload.mode
              : existing?.mode || "interactive",
            conversationId:
              payload.conversationId !== undefined
                ? payload.conversationId || null
                : existing?.conversationId || null,
            workspacePath:
              payload.workspacePath !== undefined
                ? String(payload.workspacePath || "")
                : existing?.workspacePath || "",
            model: payload.model || existing?.model || c.defaultModel || "inherit",
            voiceMode: ["inherit", "auto", "always", "only", "off"].includes(payload.voiceMode)
              ? payload.voiceMode
              : existing?.voiceMode || "inherit",
            autoReply:
              typeof payload.autoReply === "boolean"
                ? payload.autoReply
                : existing?.autoReply ?? true,
            liveProgress:
              typeof payload.liveProgress === "boolean"
                ? payload.liveProgress
                : existing?.liveProgress ?? true,
            mentionOnly:
              typeof payload.mentionOnly === "boolean"
                ? payload.mentionOnly
                : existing?.mentionOnly ?? false,
            createdAt: existing?.createdAt || new Date().toISOString(),
            lastActivityAt: new Date().toISOString(),
          };
          if (idx >= 0) c.routes[idx] = nextRoute;
          else c.routes.push(nextRoute);
          return c;
        });

        return {
          content: [{ type: "text", text: "Route saved" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "delete_route") {
        const id = String(payload.id || "");
        updateConfig(dataDir, (c) => {
          c.routes = c.routes.filter((r) => r.id !== id);
          return c;
        });
        return {
          content: [{ type: "text", text: "Route deleted" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "create_forum_topic") {
        const cfg = loadConfig(dataDir);
        const chatId = String(payload.chatId || "").trim();
        const name = String(payload.name || "").trim();
        if (!cfg.botToken || !chatId || !name) {
          return {
            content: [{ type: "text", text: "Missing fields" }],
            structuredContent: { ok: false, error: "Provide supergroup Chat ID and Topic Name." },
          };
        }
        const res = await createForumTopic(cfg.botToken, { chatId, name });
        if (!res.ok) {
          return {
            content: [{ type: "text", text: res.error || "Failed" }],
            structuredContent: {
              ok: false,
              error: `${res.error} (Ensure bot is admin with "Manage Topics" in a Forum-enabled supergroup)`,
            },
          };
        }
        const threadId = res.result.message_thread_id;
        updateConfig(dataDir, (c) => {
          c.routes.push({
            id: createRouteId(),
            label: `#${name}`,
            chatId,
            threadId,
            chatType: "supergroup",
            mode: payload.mode || "interactive",
            conversationId: payload.conversationId || null,
            workspacePath: "",
            model: payload.model || c.defaultModel || "inherit",
            autoReply: true,
            liveProgress: true,
            createdAt: new Date().toISOString(),
            lastActivityAt: new Date().toISOString(),
          });
          return c;
        });
        return {
          content: [{ type: "text", text: `Created topic #${name}` }],
          structuredContent: { ok: true, threadId, snapshot: await buildSnapshot() },
        };
      }

      if (action === "quick_send") {
        const cfg = loadConfig(dataDir);
        const text = String(payload.text || "").trim();
        if (!cfg.botToken || !text) {
          return {
            content: [{ type: "text", text: "Missing text or token" }],
            structuredContent: { ok: false, error: "Enter a message to send." },
          };
        }
        const target = resolveTargetRoute(cfg, { routeId: payload.routeId });
        if (!target) {
          return {
            content: [{ type: "text", text: "No route" }],
            structuredContent: { ok: false, error: "No Telegram route configured." },
          };
        }
        const level = payload.level || "none";
        const chunks = splitMarkdownForTelegram(formatWithLevel(text, level));
        for (const chunk of chunks) {
          const res = await sendMessage(cfg.botToken, {
            chatId: target.chatId,
            threadId: target.threadId,
            text: chunk,
          });
          if (!res.ok) {
            return {
              content: [{ type: "text", text: res.error || "Send failed" }],
              structuredContent: { ok: false, error: res.error },
            };
          }
        }
        updateState(dataDir, (s) => {
          s.stats.messagesOut += chunks.length;
          return s;
        });
        appendEvent(dataDir, {
          kind: "dashboard_send",
          direction: "out",
          chatId: target.chatId,
          threadId: target.threadId,
          routeId: target.routeId,
          summary: text.slice(0, 120),
          tokens: 0,
        });
        return {
          content: [{ type: "text", text: "Sent" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "dismiss_inbox_item") {
        const id = String(payload.id || "");
        updateState(dataDir, (s) => {
          s.inbox = (s.inbox || []).filter((item) => item.id !== id);
          return s;
        });
        return {
          content: [{ type: "text", text: "Dismissed" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "clear_events") {
        const eventsFile = path.join(dataDir, "events.jsonl");
        try {
          fs.writeFileSync(eventsFile, "", { mode: 0o600 });
        } catch {
          // ignore
        }
        return {
          content: [{ type: "text", text: "Cleared events" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      if (action === "reset_bot") {
        updateConfig(dataDir, (c) => {
          c.botToken = "";
          c.botInfo = null;
          c.admins = [];
          c.routes = [];
          return c;
        });
        updateState(dataDir, (s) => {
          s.pairing = null;
          return s;
        });
        return {
          content: [{ type: "text", text: "Disconnected bot" }],
          structuredContent: { ok: true, snapshot: await buildSnapshot() },
        };
      }

      return {
        content: [{ type: "text", text: `Unknown action: ${action}` }],
        structuredContent: { ok: false, error: `Unknown action: ${action}` },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: String(err?.message || err) }],
        structuredContent: { ok: false, error: String(err?.message || err) },
      };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`telegram-bridge mcp-server fatal: ${err?.stack || err}\n`);
  process.exit(1);
});
