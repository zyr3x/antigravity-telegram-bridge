import fs from "node:fs";
import path from "node:path";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import {
  escapeHtml,
  formatWithLevel,
  splitMarkdownForTelegram,
} from "../core/formatter.mjs";
import { BOT_COMMANDS } from "../core/router.mjs";
import {
  appendEvent,
  createRouteId,
  detectLegacyEnv,
  generatePairingCode,
  loadConfig,
  updateConfig,
  updateState,
} from "../core/store.mjs";
import {
  createForumTopic,
  getMe,
  sendChatAction,
  sendMedia,
  sendMessage,
  setMyCommands,
} from "../core/telegram-api.mjs";
import { synthesizeSpeech } from "../core/tts.mjs";

const UI_ACTION_NAMES = [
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
];

// ---------------------------------------------------------------------------
// App-Only Multiplexed Tool: ui_action (Hidden from model — 0 context tokens!)
// ---------------------------------------------------------------------------

export function registerUiActions(server, ctx) {
  const {
    dataDir,
    buildSnapshot,
    pollUpdatesOnceIfUnowned,
    resolveTargetRoute,
  } = ctx;

  const handlers = {
    async get_snapshot() {
      const snapshot = await buildSnapshot();
      return { content: [{ type: "text", text: "ok" }], structuredContent: { ok: true, snapshot } };
    },

    async verify_and_save_token(payload) {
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
    },

    async start_pairing() {
      const pairing = generatePairingCode(dataDir);
      return {
        content: [{ type: "text", text: `Pairing code ${pairing.code} ready` }],
        structuredContent: { ok: true, snapshot: await buildSnapshot() },
      };
    },

    async poll_pairing_once() {
      const pollRes = await pollUpdatesOnceIfUnowned(1);
      return {
        content: [{ type: "text", text: "polled" }],
        structuredContent: { ok: true, pollRes, snapshot: await buildSnapshot() },
      };
    },

    async import_legacy_env() {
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
    },

    async add_admin_manual(payload) {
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
    },

    async remove_admin(payload) {
      const rawId = String(payload.adminId || "");
      updateConfig(dataDir, (c) => {
        c.admins = c.admins.filter((a) => String(a.id) !== rawId);
        return c;
      });
      return {
        content: [{ type: "text", text: "Removed admin" }],
        structuredContent: { ok: true, snapshot: await buildSnapshot() },
      };
    },

    async send_test_ping(payload) {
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
    },

    async test_voice_tts(payload) {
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
    },

    async toggle_bridge(payload) {
      updateConfig(dataDir, (c) => {
        if (typeof payload.enabled === "boolean") c.enabled = payload.enabled;
        if (typeof payload.pollingPaused === "boolean") c.pollingPaused = payload.pollingPaused;
        return c;
      });
      return {
        content: [{ type: "text", text: "Updated bridge state" }],
        structuredContent: { ok: true, snapshot: await buildSnapshot() },
      };
    },

    async save_events_config(payload) {
      updateConfig(dataDir, (c) => {
        if (typeof payload.defaultModel === "string") c.defaultModel = payload.defaultModel;
        if (typeof payload.uploadsDir === "string") c.uploadsDir = payload.uploadsDir.trim();
        const ev = payload.events && typeof payload.events === "object" ? { ...payload.events } : {};
        if (ev.voiceReplyMode && ["auto", "always", "only", "off"].includes(ev.voiceReplyMode)) {
          ev.voiceReplyOnVoice = ev.voiceReplyMode !== "off";
        } else if (typeof ev.voiceReplyOnVoice === "boolean" && !ev.voiceReplyMode) {
          ev.voiceReplyMode = ev.voiceReplyOnVoice ? "auto" : "off";
        }
        if (ev.agentEmbedMode && !["photo_miniapp", "photo", "miniapp", "off"].includes(ev.agentEmbedMode)) {
          delete ev.agentEmbedMode;
        }
        if (ev.agentEmbedTheme && !["dark", "light"].includes(ev.agentEmbedTheme)) {
          delete ev.agentEmbedTheme;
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
    },

    async upsert_route(payload) {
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
    },

    async delete_route(payload) {
      const id = String(payload.id || "");
      updateConfig(dataDir, (c) => {
        c.routes = c.routes.filter((r) => r.id !== id);
        return c;
      });
      return {
        content: [{ type: "text", text: "Route deleted" }],
        structuredContent: { ok: true, snapshot: await buildSnapshot() },
      };
    },

    async create_forum_topic(payload) {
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
    },

    async quick_send(payload) {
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
    },

    async dismiss_inbox_item(payload) {
      const id = String(payload.id || "");
      updateState(dataDir, (s) => {
        s.inbox = (s.inbox || []).filter((item) => item.id !== id);
        return s;
      });
      return {
        content: [{ type: "text", text: "Dismissed" }],
        structuredContent: { ok: true, snapshot: await buildSnapshot() },
      };
    },

    async clear_events() {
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
    },

    async reset_bot() {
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
    },
  };

  registerAppTool(
    server,
    "ui_action",
    {
      title: "Dashboard Action",
      description: "Internal UI controller for the Telegram Bridge MCP App dashboard.",
      inputSchema: z.object({
        action: z.enum(UI_ACTION_NAMES),
        payload: z.record(z.string(), z.unknown()).optional(),
      }),
      _meta: {
        ui: { visibility: ["app"] },
      },
    },
    async ({ action, payload = {} }) => {
      try {
        const handler = handlers[action];
        if (handler) {
          return await handler(payload);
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
}
