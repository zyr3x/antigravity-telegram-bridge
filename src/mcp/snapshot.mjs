import path from "node:path";
import {
  DEFAULT_ANTIGRAVITY_MODELS,
  discoverAvailableModels,
  getAgentApiDiagnostics,
  listAntigravityConversations,
} from "../core/agentapi.mjs";
import { BOT_COMMANDS, processTelegramUpdate } from "../core/router.mjs";
import {
  acquirePollerLock,
  detectLegacyEnv,
  findRouteForConversation,
  getPrimaryAdminChat,
  isConfigured,
  loadConfig,
  loadState,
  readEvents,
  readPollerLock,
  releasePollerLock,
  sanitizeConfigForUi,
  updateState,
} from "../core/store.mjs";
import { getUpdates, setMyCommands } from "../core/telegram-api.mjs";

export function resolveTargetRoute(config, { routeId, chatId, threadId } = {}) {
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

export function createSnapshotController({ dataDir, version }) {
  let modelRefreshInFlight = false;
  let commandsSyncedOnce = false;

  function syncBotCommandsOnce(config = loadConfig(dataDir)) {
    if (config?.botToken && config.admins?.length > 0 && !commandsSyncedOnce) {
      commandsSyncedOnce = true;
      setMyCommands(config.botToken, BOT_COMMANDS).catch(() => {});
      return true;
    }
    return false;
  }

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

  async function buildSnapshot() {
    triggerBackgroundModelDiscovery(false);
    const config = loadConfig(dataDir);
    syncBotCommandsOnce(config);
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
      version,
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
    syncBotCommandsOnce(config);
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

  return {
    buildSnapshot,
    triggerBackgroundModelDiscovery,
    pollUpdatesOnceIfUnowned,
    resolveTargetRoute,
    syncBotCommandsOnce,
  };
}
