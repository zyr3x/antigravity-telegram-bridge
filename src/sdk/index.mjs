import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  MAX_EMBED_HTML_BYTES,
  buildEmbedViewerPayload,
  extractAgentEmbeds,
  extractHtmlReadableText,
  extractHtmlTitle,
  findHeadlessBrowser,
  renderHtmlToPng,
  resolveSafeEmbedHtml,
  wrapAntigravityHtml,
} from "../core/embed.mjs";
import {
  escapeHtml,
  formatWithLevel,
  markdownToTelegramHtml,
  splitMarkdownForTelegram,
} from "../core/formatter.mjs";
import { getDataPaths, resolveDataDir } from "../core/paths.mjs";
import {
  BOT_COMMANDS,
  clearRouterExtensions,
  getAllBotCommands,
  processTelegramUpdate,
  registerRouterCommand,
  registerUpdateMiddleware,
  unregisterRouterCommand,
  unregisterUpdateMiddleware,
} from "../core/router.mjs";
import { isBlockedMediaPath } from "../core/security.mjs";
import {
  DEFAULT_VIEWER_URL,
  MAX_WEBAPP_URL_LEN,
  analyzeAssistantReply,
  buildDeckKeyboard,
  buildViewerUrl,
  collectWorkspaceGitDiff,
  decodeUiFragment,
  encodeUiFragment,
  parseUnifiedDiffFiles,
  renderWidgetTelegramPreview,
} from "../core/smart-ui.mjs";
import {
  appendEvent,
  createRouteId,
  getPrimaryAdminChat,
  isConfigured,
  isQuietHours,
  loadConfig,
  loadState,
  sanitizeConfigForUi,
  updateConfig,
  updateState,
} from "../core/store.mjs";
import {
  buildInlineKeyboard,
  createForumTopic,
  redactToken,
  sendBufferDocument,
  sendChatAction,
  sendMedia,
  sendMessage,
} from "../core/telegram-api.mjs";
import {
  ensureVoiceOggOpus,
  stripMarkdownForSpeech,
  synthesizeSpeech,
} from "../core/tts.mjs";

const VALID_UI_KINDS = new Set(["table", "chart", "diff", "cards", "form", "html"]);
const VIEWER_HTML_PATH = fileURLToPath(new URL("../../docs/view.html", import.meta.url));
let cachedViewerHtml = null;

function loadViewerHtmlTemplate() {
  if (cachedViewerHtml === null) {
    cachedViewerHtml = fs.readFileSync(VIEWER_HTML_PATH, "utf8");
  }
  return cachedViewerHtml;
}

function normalizeReplyMarkup(replyMarkup) {
  if (!replyMarkup) return null;
  if (Array.isArray(replyMarkup)) {
    return buildInlineKeyboard(replyMarkup);
  }
  return replyMarkup;
}

/**
 * Creates a zero-dependency programmatic Bridge for Telegram SDK client.
 *
 * @param {object} [options]
 * @param {string} [options.dataDir] Override PLUGIN_DATA directory path
 * @param {string} [options.botToken] Explicit Telegram Bot API token override
 * @param {string} [options.viewerUrl] Custom static Mini App viewer URL override
 */
export function createTelegramBridge(options = {}) {
  const dataDir = options.dataDir ? path.resolve(options.dataDir) : resolveDataDir([]);
  const explicitBotToken = typeof options.botToken === "string" ? options.botToken.trim() : "";
  const defaultViewerUrl =
    typeof options.viewerUrl === "string" && options.viewerUrl.trim()
      ? options.viewerUrl.trim()
      : DEFAULT_VIEWER_URL;

  function resolveEffectiveToken(config) {
    return explicitBotToken || String(config?.botToken || "").trim();
  }

  function resolveTarget(config, { chatId, routeId, threadId } = {}) {
    if (chatId != null && String(chatId).trim() !== "") {
      return {
        chatId: String(chatId).trim(),
        threadId: threadId != null && threadId !== "" ? Number(threadId) : null,
        label: `Chat ${chatId}`,
        routeId: null,
      };
    }

    if (routeId) {
      const found = (config.routes || []).find((r) => r.id === routeId);
      if (!found) return null;
      return {
        chatId: String(found.chatId),
        threadId: threadId != null && threadId !== "" ? Number(threadId) : (found.threadId ?? null),
        label: found.label || found.id,
        routeId: found.id,
      };
    }

    const primary = getPrimaryAdminChat(config);
    if (primary) {
      return {
        chatId: primary.chatId,
        threadId: threadId != null && threadId !== "" ? Number(threadId) : primary.threadId,
        label: "Primary Admin",
        routeId: null,
      };
    }

    return null;
  }

  function recordOutboundMessage(target, { count = 1, kind = "message_sent", summary = "" }) {
    if (count > 0) {
      updateState(dataDir, (s) => {
        s.stats.messagesOut += count;
        return s;
      });
    }
    appendEvent(dataDir, {
      kind,
      direction: "out",
      chatId: target.chatId,
      threadId: target.threadId,
      routeId: target.routeId,
      summary: String(summary || "").slice(0, 120),
    });
  }

  return {
    dataDir,

    getConfig() {
      return sanitizeConfigForUi(loadConfig(dataDir));
    },

    getState() {
      return loadState(dataDir);
    },

    getRoutes() {
      return loadConfig(dataDir).routes;
    },

    getStatus() {
      const config = loadConfig(dataDir);
      const state = loadState(dataDir);
      const token = resolveEffectiveToken(config);
      return {
        configured: isConfigured({ ...config, botToken: token }),
        botInfo: config.botInfo || null,
        daemon: state.daemon,
        stats: state.stats,
        routesCount: Array.isArray(config.routes) ? config.routes.length : 0,
      };
    },

    async send({
      text,
      level = "none",
      chatId,
      routeId,
      threadId,
      silent,
      mediaPath,
      mediaType = "document",
      ttsText,
      ttsVoice,
      ttsStyle,
      replyMarkup,
    } = {}) {
      // Security guardrail MUST run before any file read or outbound API call
      if (mediaPath) {
        const blockedReason = isBlockedMediaPath(mediaPath, dataDir);
        if (blockedReason) {
          return { ok: false, blocked: true, error: blockedReason };
        }
      }

      const config = loadConfig(dataDir);
      const token = resolveEffectiveToken(config);
      if (!token) {
        return { ok: false, error: "Telegram botToken is not configured." };
      }

      const target = resolveTarget(config, { chatId, routeId, threadId });
      if (!target) {
        return {
          ok: false,
          error: routeId ? `Route "${routeId}" not found.` : "No Telegram route or admin chat configured.",
        };
      }

      const disableNotification =
        silent ?? (isQuietHours(config) || (level === "info" && config.events?.silentInfo === true));

      if (ttsText) {
        await sendChatAction(token, {
          chatId: target.chatId,
          threadId: target.threadId,
          action: "record_voice",
        }).catch(() => {});

        const synth = await synthesizeSpeech({
          text: ttsText,
          voice: ttsVoice || config.tts?.voice || "auto",
          style: ttsStyle || "",
          config,
        });

        if (!synth.ok || !synth.path) {
          return { ok: false, error: synth.error || "Speech synthesis failed." };
        }

        try {
          const caption = text ? markdownToTelegramHtml(formatWithLevel(text, level)) : "";
          const sendKind = synth.sendKind || "voice";
          const res = await sendMedia(token, sendKind, {
            chatId: target.chatId,
            filePath: synth.path,
            caption,
            threadId: target.threadId,
            disableNotification,
          });
          if (!res.ok) {
            return { ok: false, error: res.error || "Voice upload failed." };
          }
          const messageId = res.result?.message_id ?? null;
          const messageIds = messageId != null ? [messageId] : [];
          recordOutboundMessage(target, {
            count: Math.max(1, messageIds.length),
            kind: "voice_tts_sent",
            summary: text || `[Voice ${synth.engine || "tts"}] ${ttsText}`,
          });
          return {
            ok: true,
            messageId,
            messageIds,
            chatId: target.chatId,
            threadId: target.threadId,
            engine: synth.engine || "tts",
            sendKind,
          };
        } finally {
          fs.rmSync(synth.path, { force: true });
        }
      }

      if (mediaPath) {
        const caption = text ? markdownToTelegramHtml(formatWithLevel(text, level)) : "";
        let uploadPath = mediaPath;
        let uploadKind = mediaType || "document";
        let tempOgg = null;

        if (uploadKind === "voice" && fs.existsSync(mediaPath)) {
          const conv = await ensureVoiceOggOpus(mediaPath);
          uploadPath = conv.path;
          uploadKind = conv.sendKind;
          if (conv.isTemp) tempOgg = conv.path;
        }

        try {
          const res = await sendMedia(token, uploadKind, {
            chatId: target.chatId,
            filePath: uploadPath,
            caption,
            threadId: target.threadId,
            disableNotification,
          });
          if (!res.ok) {
            return { ok: false, error: res.error || "Media upload failed." };
          }
          const messageId = res.result?.message_id ?? null;
          const messageIds = messageId != null ? [messageId] : [];
          recordOutboundMessage(target, {
            count: Math.max(1, messageIds.length),
            kind: "media_sent",
            summary: text || path.basename(mediaPath),
          });
          return {
            ok: true,
            messageId,
            messageIds,
            chatId: target.chatId,
            threadId: target.threadId,
            mediaType: uploadKind,
          };
        } finally {
          if (tempOgg) fs.rmSync(tempOgg, { force: true });
        }
      }

      if (text) {
        const chunks = splitMarkdownForTelegram(formatWithLevel(text, level));
        if (chunks.length === 0) {
          return { ok: false, error: "Message text is empty." };
        }
        const markup = normalizeReplyMarkup(replyMarkup);
        const messageIds = [];
        let error = null;

        for (let i = 0; i < chunks.length; i++) {
          const res = await sendMessage(token, {
            chatId: target.chatId,
            threadId: target.threadId,
            text: chunks[i],
            disableNotification: disableNotification || i > 0,
            replyMarkup: i === chunks.length - 1 ? markup : null,
          });
          if (res.ok && res.result?.message_id != null) {
            messageIds.push(res.result.message_id);
          } else if (res.ok) {
            // Accepted without numeric message_id
          } else {
            error = res.error || "Send failed.";
            break;
          }
        }

        if (messageIds.length > 0) {
          recordOutboundMessage(target, {
            count: messageIds.length,
            kind: "message_sent",
            summary: text,
          });
        }

        if (error) {
          return { ok: false, messageIds, chatId: target.chatId, threadId: target.threadId, error };
        }

        return {
          ok: true,
          messageId: messageIds[0] ?? null,
          messageIds,
          chatId: target.chatId,
          threadId: target.threadId,
        };
      }

      return { ok: false, error: "Provide text, ttsText, or mediaPath." };
    },

    async speak({
      text,
      voice = "auto",
      style = "",
      caption = "",
      chatId,
      routeId,
      threadId,
      silent,
    } = {}) {
      const spokenText = stripMarkdownForSpeech(text);
      if (!spokenText) {
        return { ok: false, error: "Empty text for speech synthesis." };
      }

      const config = loadConfig(dataDir);
      const token = resolveEffectiveToken(config);
      if (!token) {
        return { ok: false, error: "Telegram botToken is not configured." };
      }

      const target = resolveTarget(config, { chatId, routeId, threadId });
      if (!target) {
        return {
          ok: false,
          error: routeId ? `Route "${routeId}" not found.` : "No Telegram route or admin chat configured.",
        };
      }

      const disableNotification = silent ?? isQuietHours(config);
      await sendChatAction(token, {
        chatId: target.chatId,
        threadId: target.threadId,
        action: "record_voice",
      }).catch(() => {});

      const synth = await synthesizeSpeech({
        text: spokenText,
        voice: voice || config.tts?.voice || "auto",
        style,
        config,
      });

      if (!synth.ok || !synth.path) {
        return { ok: false, error: synth.error || "Speech synthesis failed." };
      }

      try {
        const htmlCaption = caption ? markdownToTelegramHtml(caption) : "";
        const sendKind = synth.sendKind || "voice";
        const res = await sendMedia(token, sendKind, {
          chatId: target.chatId,
          filePath: synth.path,
          caption: htmlCaption,
          threadId: target.threadId,
          disableNotification,
        });
        if (!res.ok) {
          return { ok: false, error: res.error || "Voice upload failed." };
        }
        const messageId = res.result?.message_id ?? null;
        const messageIds = messageId != null ? [messageId] : [];
        recordOutboundMessage(target, {
          count: Math.max(1, messageIds.length),
          kind: "voice_tts_sent",
          summary: caption || `[Voice ${synth.engine || "tts"}] ${spokenText}`,
        });
        return {
          ok: true,
          messageId,
          messageIds,
          chatId: target.chatId,
          threadId: target.threadId,
          engine: synth.engine || "tts",
          sendKind,
          spokenText,
        };
      } finally {
        fs.rmSync(synth.path, { force: true });
      }
    },

    async ui({
      kind,
      title,
      summary = "",
      data = {},
      htmlPath,
      renderPhoto,
      theme,
      gitDiffCwd,
      buttonLabel = "✨ Open Interactive UI",
      chatId,
      routeId,
      threadId,
      silent,
      viewerUrl,
    } = {}) {
      if (!VALID_UI_KINDS.has(kind)) {
        return {
          ok: false,
          error: `Unsupported UI kind "${kind}". Expected one of: table, chart, diff, cards, form, html.`,
        };
      }

      const config = loadConfig(dataDir);
      const token = resolveEffectiveToken(config);
      if (!token) {
        return { ok: false, error: "Telegram botToken is not configured." };
      }

      const target = resolveTarget(config, { chatId, routeId, threadId });
      if (!target) {
        return {
          ok: false,
          error: routeId ? `Route "${routeId}" not found.` : "No Telegram route or admin chat configured.",
        };
      }

      let widgetData = data && typeof data === "object" ? { ...data } : {};
      let resolvedTitle = String(title || "");
      let resolvedSummary = String(summary || "");

      if (kind === "diff") {
        if (gitDiffCwd) {
          const collected = collectWorkspaceGitDiff(gitDiffCwd);
          if (!collected || collected.files.length === 0) {
            return { ok: false, error: "No git changes found in the specified workspace." };
          }
          widgetData = { files: collected.files };
          if (!resolvedSummary) {
            resolvedSummary = `${collected.label} · ${collected.files.length} file(s)`;
          }
        } else if (typeof widgetData.patch === "string" && !Array.isArray(widgetData.files)) {
          widgetData.files = parseUnifiedDiffFiles(widgetData.patch);
          delete widgetData.patch;
        }
      } else if (kind === "html") {
        const sourcePath = htmlPath || (typeof widgetData.htmlPath === "string" ? widgetData.htmlPath : "");
        if (sourcePath) {
          const resolved = resolveSafeEmbedHtml(sourcePath, dataDir);
          if (!resolved.ok) {
            return { ok: false, blocked: Boolean(resolved.blocked), error: resolved.error };
          }
          widgetData = {
            html: resolved.html,
            fileName: resolved.fileName,
            theme: theme || config.events?.agentEmbedTheme || "dark",
          };
          if (!resolvedTitle) resolvedTitle = resolved.title;
          if (!resolvedSummary) resolvedSummary = resolved.fileName;
        } else if (typeof widgetData.html === "string" && widgetData.html.trim()) {
          if (Buffer.byteLength(widgetData.html, "utf8") > MAX_EMBED_HTML_BYTES) {
            return {
              ok: false,
              error: `HTML payload exceeds ${Math.round(MAX_EMBED_HTML_BYTES / 1024)} KB limit.`,
            };
          }
          widgetData = {
            html: widgetData.html,
            fileName: typeof widgetData.fileName === "string" ? widgetData.fileName : "card.html",
            theme: theme || config.events?.agentEmbedTheme || "dark",
          };
          if (!resolvedTitle) resolvedTitle = extractHtmlTitle(widgetData.html, widgetData.fileName);
        } else {
          return { ok: false, error: "For kind='html', provide htmlPath or data.html." };
        }
      }

      if (!resolvedTitle) resolvedTitle = "Interactive View";

      let formId = null;
      if (kind === "form") {
        formId = crypto.randomBytes(3).toString("hex");
        updateState(dataDir, (s) => {
          s.pendingForms[formId] = {
            id: formId,
            conversationId: process.env.ANTIGRAVITY_CONVERSATION_ID || null,
            chatId: target.chatId,
            threadId: target.threadId,
            title: resolvedTitle,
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
        kind,
        title: resolvedTitle,
        summary: resolvedSummary,
        formId,
        botUsername: config.botInfo?.username || "",
        data: widgetData,
      };

      const previewHtml = renderWidgetTelegramPreview(payloadObj);
      const effectiveBaseUrl = viewerUrl || defaultViewerUrl;
      const url = buildViewerUrl(payloadObj, effectiveBaseUrl);
      const disableNotification = silent ?? isQuietHours(config);
      const isPrivateDm = !String(target.chatId).startsWith("-") && target.threadId == null;

      let res;
      let deliveryMode = "mini_app";
      const btnText = buttonLabel || "✨ Open Interactive UI";
      const miniAppFits = url.length <= MAX_WEBAPP_URL_LEN;
      const miniAppBtn = miniAppFits
        ? isPrivateDm
          ? { text: btnText, web_app: { url } }
          : { text: btnText, url }
        : null;

      if (kind === "html" && renderPhoto === true) {
        const rendered = await renderHtmlToPng(widgetData.html, {
          theme: widgetData.theme || config.events?.agentEmbedTheme || "dark",
          dataDir,
        }).catch(() => ({ ok: false }));
        if (rendered?.ok && rendered.path) {
          try {
            deliveryMode = miniAppFits ? "photo_miniapp" : "photo_standalone_html";
            res = await sendMedia(token, "photo", {
              chatId: target.chatId,
              filePath: rendered.path,
              caption: `🖼 <b>${escapeHtml(resolvedTitle)}</b>${resolvedSummary ? `\n<i>${escapeHtml(resolvedSummary)}</i>` : ""}`,
              threadId: target.threadId,
              disableNotification,
              replyMarkup: miniAppBtn ? buildInlineKeyboard([[miniAppBtn]]) : null,
            });
            if (res.ok && !miniAppFits) {
              const safeJson = JSON.stringify(payloadObj).replace(/<\/script>/gi, "<\\/script>");
              const standaloneHtml = loadViewerHtmlTemplate().replace(
                "/* __INLINE_PAYLOAD_SLOT__ */",
                () => `window.__INLINE_UI_PAYLOAD__ = ${safeJson};`
              );
              await sendBufferDocument(token, {
                chatId: target.chatId,
                threadId: target.threadId,
                buffer: Buffer.from(standaloneHtml, "utf8"),
                fileName: widgetData.fileName || `${kind}_${Date.now()}.html`,
                mimeType: "text/html;charset=utf-8",
                caption: `✨ <b>${escapeHtml(resolvedTitle)}</b> (Interactive HTML)`,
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
          res = await sendMessage(token, {
            chatId: target.chatId,
            threadId: target.threadId,
            text: previewHtml,
            disableNotification,
            replyMarkup: buildInlineKeyboard([[miniAppBtn]]),
          });
        } else {
          deliveryMode = "standalone_html";
          const safeJson = JSON.stringify(payloadObj).replace(/<\/script>/gi, "<\\/script>");
          const standaloneHtml = loadViewerHtmlTemplate().replace(
            "/* __INLINE_PAYLOAD_SLOT__ */",
            () => `window.__INLINE_UI_PAYLOAD__ = ${safeJson};`
          );
          res = await sendBufferDocument(token, {
            chatId: target.chatId,
            threadId: target.threadId,
            buffer: Buffer.from(standaloneHtml, "utf8"),
            fileName: `${kind}_${Date.now()}.html`,
            mimeType: "text/html;charset=utf-8",
            caption: previewHtml,
            disableNotification,
          });
        }
      }

      if (!res.ok) {
        return { ok: false, deliveryMode, error: res.error || "Failed to send interactive UI." };
      }

      const messageId = res.result?.message_id ?? null;
      recordOutboundMessage(target, {
        count: 1,
        kind: `ui_${kind}_sent`,
        summary: `${kind.toUpperCase()}: ${resolvedTitle}`,
      });

      return {
        ok: true,
        deliveryMode,
        url: deliveryMode === "mini_app" ? url : null,
        formId,
        messageId,
        chatId: target.chatId,
        threadId: target.threadId,
      };
    },

    async ask({ question, options: choices, chatId, routeId, threadId, silent } = {}) {
      const trimmedQuestion = String(question || "").trim();
      if (!trimmedQuestion) {
        return { ok: false, error: "Question is required." };
      }
      if (!Array.isArray(choices) || choices.length < 2 || choices.length > 6) {
        return { ok: false, error: "Provide between 2 and 6 options." };
      }
      const normalizedOptions = choices.map((c) => String(c ?? "").trim()).filter(Boolean);
      if (normalizedOptions.length < 2 || normalizedOptions.length > 6) {
        return { ok: false, error: "Provide between 2 and 6 non-empty options." };
      }

      const config = loadConfig(dataDir);
      const token = resolveEffectiveToken(config);
      if (!token) {
        return { ok: false, error: "Telegram botToken is not configured." };
      }

      const target = resolveTarget(config, { chatId, routeId, threadId });
      if (!target) {
        return {
          ok: false,
          error: routeId ? `Route "${routeId}" not found.` : "No Telegram route or admin chat configured.",
        };
      }

      const askId = crypto.randomBytes(4).toString("hex");
      const rows = [];
      for (let i = 0; i < normalizedOptions.length; i += 2) {
        rows.push(
          normalizedOptions.slice(i, i + 2).map((label, offset) => ({
            text: label,
            callback_data: `ask:${askId}:${i + offset}`,
          }))
        );
      }

      const disableNotification = silent ?? isQuietHours(config);
      const sent = await sendMessage(token, {
        chatId: target.chatId,
        threadId: target.threadId,
        text: `❓ <b>Decision Needed</b>\n\n${escapeHtml(trimmedQuestion)}`,
        disableNotification,
        replyMarkup: buildInlineKeyboard(rows),
      });

      if (!sent.ok) {
        return { ok: false, error: sent.error || "Failed to send decision prompt." };
      }

      const askRecord = {
        id: askId,
        chatId: target.chatId,
        threadId: target.threadId,
        targetLabel: target.label,
        conversationId: process.env.ANTIGRAVITY_CONVERSATION_ID || null,
        messageId: sent.result?.message_id ?? null,
        question: trimmedQuestion,
        options: normalizedOptions,
        status: "pending",
        answer: null,
        answeredBy: null,
        asyncForward: true,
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
        routeId: target.routeId,
        summary: trimmedQuestion.slice(0, 120),
      });

      return {
        ok: true,
        askId,
        messageId: askRecord.messageId,
        ask: askRecord,
      };
    },

    async createTopic({ chatId, name, iconColor } = {}) {
      if (chatId == null || String(chatId).trim() === "") {
        return { ok: false, error: "chatId is required." };
      }
      const trimmedName = String(name || "").trim();
      if (!trimmedName) {
        return { ok: false, error: "Topic name is required." };
      }

      const config = loadConfig(dataDir);
      const token = resolveEffectiveToken(config);
      if (!token) {
        return { ok: false, error: "Telegram botToken is not configured." };
      }

      const res = await createForumTopic(token, {
        chatId: String(chatId).trim(),
        name: trimmedName,
        iconColor: iconColor ?? null,
      });

      if (!res.ok) {
        return { ok: false, error: res.error || "createForumTopic failed." };
      }

      const threadId = res.result?.message_thread_id;
      const newRoute = {
        id: createRouteId(),
        label: `#${trimmedName}`,
        chatId: String(chatId).trim(),
        threadId,
        chatType: "supergroup",
        mode: "interactive",
        conversationId: process.env.ANTIGRAVITY_CONVERSATION_ID || null,
        workspacePath: "",
        model: config.defaultModel || "inherit",
        autoReply: true,
        liveProgress: config.events?.liveProgress !== false,
        createdAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
      };

      updateConfig(dataDir, (cfg) => {
        cfg.routes.push(newRoute);
        return cfg;
      });

      appendEvent(dataDir, {
        kind: "topic_created",
        direction: "out",
        chatId: newRoute.chatId,
        threadId,
        routeId: newRoute.id,
        summary: newRoute.label,
      });

      return {
        ok: true,
        threadId,
        route: newRoute,
      };
    },

    registerCommand(name, handler, cmdOptions = {}) {
      return registerRouterCommand(name, handler, cmdOptions);
    },

    use(middleware) {
      return registerUpdateMiddleware(middleware);
    },

    processUpdate(update) {
      return processTelegramUpdate(dataDir, update);
    },
  };
}

// Re-export core building blocks for direct functional imports
export {
  DEFAULT_VIEWER_URL,
  MAX_WEBAPP_URL_LEN,
  encodeUiFragment,
  decodeUiFragment,
  buildViewerUrl,
  analyzeAssistantReply,
  buildDeckKeyboard,
  collectWorkspaceGitDiff,
  parseUnifiedDiffFiles,
  renderWidgetTelegramPreview,
  escapeHtml,
  markdownToTelegramHtml,
  splitMarkdownForTelegram,
  formatWithLevel,
  synthesizeSpeech,
  stripMarkdownForSpeech,
  ensureVoiceOggOpus,
  isBlockedMediaPath,
  redactToken,
  resolveDataDir,
  getDataPaths,
  loadConfig,
  loadState,
  sanitizeConfigForUi,
  BOT_COMMANDS,
  getAllBotCommands,
  registerRouterCommand,
  unregisterRouterCommand,
  registerUpdateMiddleware,
  unregisterUpdateMiddleware,
  clearRouterExtensions,
  processTelegramUpdate,
  extractAgentEmbeds,
  resolveSafeEmbedHtml,
  extractHtmlReadableText,
  extractHtmlTitle,
  wrapAntigravityHtml,
  findHeadlessBrowser,
  renderHtmlToPng,
  buildEmbedViewerPayload,
};
