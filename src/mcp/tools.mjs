import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import {
  MAX_EMBED_HTML_BYTES,
  extractHtmlTitle,
  renderHtmlToPng,
  resolveSafeEmbedHtml,
} from "../core/embed.mjs";
import {
  escapeHtml,
  formatWithLevel,
  splitMarkdownForTelegram,
} from "../core/formatter.mjs";
import { isBlockedMediaPath } from "../core/security.mjs";
import {
  MAX_WEBAPP_URL_LEN,
  buildViewerUrl,
  collectWorkspaceGitDiff,
  parseUnifiedDiffFiles,
  renderWidgetTelegramPreview,
} from "../core/smart-ui.mjs";
import {
  appendEvent,
  createRouteId,
  isConfigured,
  isQuietHours,
  loadConfig,
  loadState,
  updateConfig,
  updateState,
} from "../core/store.mjs";
import {
  buildInlineKeyboard,
  createForumTopic,
  sendBufferDocument,
  sendChatAction,
  sendMedia,
  sendMessage,
} from "../core/telegram-api.mjs";
import { ensureVoiceOggOpus, synthesizeSpeech } from "../core/tts.mjs";
import { VIEWER_HTML } from "../ui/generated-html.mjs";

const DEFAULT_DASHBOARD_URI = "ui://telegram-bridge/dashboard.html";
const DEFAULT_CARD_URI = "ui://telegram-bridge/status-card.html";

export function registerModelTools(server, ctx) {
  const {
    dataDir,
    dashboardUri = DEFAULT_DASHBOARD_URI,
    cardUri = DEFAULT_CARD_URI,
    buildSnapshot,
    pollUpdatesOnceIfUnowned,
    resolveTargetRoute,
    syncBotCommandsOnce,
  } = ctx;

  // ---------------------------------------------------------------------------
  // Model-Visible Tool 1: open_dashboard (Aux Pane + Full-Page Global Sidebar)
  // ---------------------------------------------------------------------------

  registerAppTool(
    server,
    "open_dashboard",
    {
      title: "Telegram Bridge",
      description:
        "Open the Bridge for Telegram dashboard (setup wizard, 1-tap pairing, capture inbox, multi-chat/topic routes, event hooks, and live feed).",
      inputSchema: z.object({
        tab: z
          .enum(["overview", "inbox", "routes", "events", "feed"])
          .optional()
          .describe("Optional initial dashboard tab."),
      }),
      _meta: {
        ui: { resourceUri: dashboardUri },
        "com.google.antigravity/ui": {
          entrypoints: [
            {
              type: "aux_pane",
              title: "Telegram Bridge",
              tabKey: "resourceUri",
              hideFloatingComposer: true,
            },
            {
              type: "global",
              title: "Telegram Bridge",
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
        ui: { resourceUri: cardUri },
      },
    },
    async (args) => {
      const config = loadConfig(dataDir);
      syncBotCommandsOnce(config);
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
        ui: { resourceUri: cardUri },
      },
    },
    async (args) => {
      const config = loadConfig(dataDir);
      syncBotCommandsOnce(config);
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
      syncBotCommandsOnce(config);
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
        "Send a rich interactive UI view (sortable/searchable table, bar chart, syntax-highlighted git diff viewer, filterable cards, interactive parameter form, or custom Antigravity HTML card/widget) that renders inline and opens natively inside Telegram with zero backend servers.",
      inputSchema: z.object({
        kind: z.enum(["table", "chart", "diff", "cards", "form", "html"]).describe("Interactive widget type."),
        title: z.string().describe("Header title shown on the card and inside the Interactive View."),
        summary: z.string().optional().describe("Optional 1-line subtitle."),
        data: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "Widget data: table={columns:string[], rows:any[][]}; chart={items:{label,value,displayValue?}[]}; diff={patch?:string, files?:{name,additions,deletions,lines}[]}; cards={items:{title,body?,badge?,group?}[]}; form={fields:{name,label?,type?:'text'|'number'|'boolean'|'select',options?:string[],default?:any}[], submitLabel?:string}; html={html:string, fileName?:string}."
          ),
        htmlPath: z
          .string()
          .optional()
          .describe("For kind='html': path or file:// URI to a local .html/.htm Generative UI artifact."),
        renderPhoto: z
          .boolean()
          .optional()
          .describe("For kind='html': render inline Retina PNG photo card when a local browser is available (default true)."),
        theme: z
          .enum(["dark", "light"])
          .optional()
          .describe("For kind='html': Antigravity CSS token theme for inline PNG card ('dark' or 'light')."),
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
        ui: { resourceUri: cardUri },
      },
    },
    async (args) => {
      const config = loadConfig(dataDir);
      syncBotCommandsOnce(config);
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
      } else if (args.kind === "html") {
        const sourcePath = args.htmlPath || (typeof widgetData.htmlPath === "string" ? widgetData.htmlPath : "");
        if (sourcePath) {
          const resolved = resolveSafeEmbedHtml(sourcePath, dataDir);
          if (!resolved.ok) {
            return {
              isError: true,
              content: [{ type: "text", text: resolved.error || "Invalid HTML artifact path." }],
              structuredContent: { kind: "send", ok: false, error: resolved.error },
            };
          }
          widgetData = {
            html: resolved.html,
            fileName: resolved.fileName,
            theme: args.theme || config.events?.agentEmbedTheme || "dark",
          };
          if (!title) title = resolved.title;
          if (!summary) summary = resolved.fileName;
        } else if (typeof widgetData.html === "string" && widgetData.html.trim()) {
          if (Buffer.byteLength(widgetData.html, "utf8") > MAX_EMBED_HTML_BYTES) {
            return {
              isError: true,
              content: [{ type: "text", text: `HTML payload exceeds ${Math.round(MAX_EMBED_HTML_BYTES / 1024)} KB limit.` }],
              structuredContent: { kind: "send", ok: false, error: "HTML payload too large" },
            };
          }
          widgetData = {
            html: widgetData.html,
            fileName: typeof widgetData.fileName === "string" ? widgetData.fileName : "card.html",
            theme: args.theme || config.events?.agentEmbedTheme || "dark",
          };
          if (!title) title = extractHtmlTitle(widgetData.html, widgetData.fileName);
        } else {
          return {
            isError: true,
            content: [{ type: "text", text: "For kind='html', provide htmlPath or data.html." }],
            structuredContent: { kind: "send", ok: false, error: "Missing HTML content" },
          };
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
      const btnText = args.buttonLabel || "✨ Open Interactive UI";
      const miniAppFits = viewerUrl.length <= MAX_WEBAPP_URL_LEN;
      const miniAppBtn = miniAppFits
        ? isPrivateDm
          ? { text: btnText, web_app: { url: viewerUrl } }
          : { text: btnText, url: viewerUrl }
        : null;

      if (args.kind === "html" && args.renderPhoto !== false) {
        const rendered = await renderHtmlToPng(widgetData.html, {
          theme: widgetData.theme || config.events?.agentEmbedTheme || "dark",
          dataDir,
        }).catch(() => ({ ok: false }));
        if (rendered?.ok && rendered.path) {
          try {
            deliveryMode = miniAppFits ? "photo_miniapp" : "photo_standalone_html";
            res = await sendMedia(config.botToken, "photo", {
              chatId: target.chatId,
              filePath: rendered.path,
              caption: `🖼 <b>${escapeHtml(title)}</b>${summary ? `\n<i>${escapeHtml(summary)}</i>` : ""}`,
              threadId: target.threadId,
              disableNotification: silent,
              replyMarkup: miniAppBtn ? buildInlineKeyboard([[miniAppBtn]]) : null,
            });
            if (res.ok && !miniAppFits) {
              const safeJson = JSON.stringify(payloadObj).replace(/<\/script>/gi, "<\\/script>");
              const standaloneHtml = VIEWER_HTML.replace(
                "/* __INLINE_PAYLOAD_SLOT__ */",
                () => `window.__INLINE_UI_PAYLOAD__ = ${safeJson};`
              );
              await sendBufferDocument(config.botToken, {
                chatId: target.chatId,
                threadId: target.threadId,
                buffer: Buffer.from(standaloneHtml, "utf8"),
                fileName: widgetData.fileName || `html_${Date.now()}.html`,
                mimeType: "text/html;charset=utf-8",
                caption: `✨ <b>${escapeHtml(title)}</b> (Interactive HTML)`,
                disableNotification: true,
              });
            }
          } finally {
            fs.rmSync(rendered.path, { force: true });
          }
        }
      }

      if (!res) {
        if (miniAppFits) {
          res = await sendMessage(config.botToken, {
            chatId: target.chatId,
            threadId: target.threadId,
            text: previewHtml,
            disableNotification: silent,
            replyMarkup: buildInlineKeyboard([[miniAppBtn]]),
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
}
