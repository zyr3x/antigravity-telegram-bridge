import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDataPaths } from "./paths.mjs";

const MAX_EVENTS = 250;
const MAX_MESSAGE_MAP = 500;
const MAX_SESSIONS = 100;
const MAX_INBOX = 60;
const MAX_PENDING_ASKS = 50;
const MAX_DECKS = 40;
const MAX_PENDING_FORMS = 40;
const MAX_PAIRING_FAILURES = 5;

export function createDefaultConfig() {
  return {
    schemaVersion: 2,
    botToken: "",
    botInfo: null, // { id, username, first_name }
    admins: [], // [{ id, chatId, username, firstName, addedAt }]
    enabled: true,
    pollingPaused: false,
    defaultModel: "inherit",
    uploadsDir: "",
    events: {
      autoReplyOnStop: true,
      liveProgress: true,
      errorAlerts: true,
      smartActionButtons: true,
      paginatedReplies: true,
      forumTopicHub: true,
      agentEmbedMode: "photo_miniapp", // "photo_miniapp" | "photo" | "miniapp" | "off"
      agentEmbedTheme: "dark", // "dark" | "light"
      voiceReplyOnVoice: true,
      voiceReplyMode: "auto", // "auto" | "always" | "only" | "off"
      acceptIncomingVoice: true,
      notifyAllCompletions: false,
      notifyAllErrors: false,
      silentInfo: true,
      progressThrottleMs: 3000,
      maxFileSizeMb: 20,
      quietHours: {
        enabled: false,
        start: "23:00",
        end: "08:00",
      },
    },
    tts: {
      provider: "auto", // "auto" | "gemini" | "local"
      voice: "auto",
      geminiApiKey: "",
    },
    routes: [],
  };
}

export function createDefaultState() {
  return {
    schemaVersion: 2,
    offset: 0,
    pairing: null, // { code, createdAt, expiresAt }
    sessions: {}, // conversationId -> session metadata
    messageMap: {}, // "chatId:messageId" -> { conversationId, routeId, threadId, ts }
    inbox: [], // recent captured Telegram messages/files for 1-click Attach-to-Prompt
    pendingAsks: {}, // askId -> { id, chatId, threadId, question, options, status, answer, answeredBy, createdAt, answeredAt }
    decks: {}, // deckId -> { id, conversationId, chatId, threadId, pages, rawMarkdown, cwd, smart, createdAt }
    pendingForms: {}, // formId -> { id, conversationId, chatId, threadId, title, fields, status, values, createdAt }
    availableModels: null, // cached [{ value, label }] from `agy models`
    modelsUpdatedAt: null,
    stats: {
      messagesIn: 0,
      messagesOut: 0,
      localCommandsHandled: 0,
      hookDeliveries: 0,
      estimatedTokensSaved: 0,
      errors: 0,
      startedAt: new Date().toISOString(),
    },
    daemon: {
      pid: null,
      owner: null, // "sidecar" | "mcp-fallback"
      startedAt: null,
      lastHeartbeat: null,
      status: "stopped", // "running" | "paused" | "idle" | "error" | "stopped"
      lastError: null,
    },
  };
}

function deepMergeConfig(raw) {
  const def = createDefaultConfig();
  if (!raw || typeof raw !== "object") return def;
  return {
    ...def,
    ...raw,
    events: {
      ...def.events,
      ...(raw.events || {}),
      quietHours: {
        ...def.events.quietHours,
        ...(raw.events?.quietHours || {}),
      },
    },
    tts: {
      ...def.tts,
      ...(raw.tts || {}),
    },
    admins: Array.isArray(raw.admins) ? raw.admins : [],
    routes: Array.isArray(raw.routes) ? raw.routes : [],
  };
}

function deepMergeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== "object") return def;
  return {
    ...def,
    ...raw,
    sessions: raw.sessions && typeof raw.sessions === "object" ? raw.sessions : {},
    messageMap: raw.messageMap && typeof raw.messageMap === "object" ? raw.messageMap : {},
    inbox: Array.isArray(raw.inbox) ? raw.inbox : [],
    pendingAsks: raw.pendingAsks && typeof raw.pendingAsks === "object" ? raw.pendingAsks : {},
    decks: raw.decks && typeof raw.decks === "object" ? raw.decks : {},
    pendingForms: raw.pendingForms && typeof raw.pendingForms === "object" ? raw.pendingForms : {},
    availableModels: Array.isArray(raw.availableModels) ? raw.availableModels : null,
    modelsUpdatedAt: raw.modelsUpdatedAt || null,
    stats: { ...def.stats, ...(raw.stats || {}) },
    daemon: { ...def.daemon, ...(raw.daemon || {}) },
  };
}

function atomicWriteJson(filePath, data, mode = 0o600) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode });
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath) {
  try {
    const text = fs.readFileSync(filePath, "utf8");
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function loadConfig(dataDir) {
  const { configPath } = getDataPaths(dataDir);
  return deepMergeConfig(readJsonSafe(configPath));
}

export function saveConfig(dataDir, config) {
  const { configPath } = getDataPaths(dataDir);
  const merged = deepMergeConfig(config);
  atomicWriteJson(configPath, merged, 0o600);
  return merged;
}

export function updateConfig(dataDir, updater) {
  const current = loadConfig(dataDir);
  const next = updater(current) || current;
  return saveConfig(dataDir, next);
}

export function loadState(dataDir) {
  const { statePath } = getDataPaths(dataDir);
  return deepMergeState(readJsonSafe(statePath));
}

export function saveState(dataDir, state) {
  const { statePath } = getDataPaths(dataDir);
  const merged = deepMergeState(state);

  // Prune messageMap to MAX_MESSAGE_MAP newest entries
  const mapEntries = Object.entries(merged.messageMap);
  if (mapEntries.length > MAX_MESSAGE_MAP) {
    mapEntries.sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));
    merged.messageMap = Object.fromEntries(mapEntries.slice(0, MAX_MESSAGE_MAP));
  }

  // Prune sessions to MAX_SESSIONS most recent entries
  const sessEntries = Object.entries(merged.sessions);
  if (sessEntries.length > MAX_SESSIONS) {
    sessEntries.sort((a, b) =>
      String(b[1]?.lastActiveAt || "").localeCompare(String(a[1]?.lastActiveAt || ""))
    );
    merged.sessions = Object.fromEntries(sessEntries.slice(0, MAX_SESSIONS));
  }

  // Prune inbox to MAX_INBOX newest items
  if (merged.inbox.length > MAX_INBOX) {
    merged.inbox = merged.inbox.slice(0, MAX_INBOX);
  }

  // Prune pendingAsks to MAX_PENDING_ASKS newest entries
  const askEntries = Object.entries(merged.pendingAsks);
  if (askEntries.length > MAX_PENDING_ASKS) {
    askEntries.sort((a, b) =>
      String(b[1]?.createdAt || "").localeCompare(String(a[1]?.createdAt || ""))
    );
    merged.pendingAsks = Object.fromEntries(askEntries.slice(0, MAX_PENDING_ASKS));
  }

  // Prune decks & pendingForms
  const deckEntries = Object.entries(merged.decks);
  if (deckEntries.length > MAX_DECKS) {
    deckEntries.sort((a, b) =>
      String(b[1]?.createdAt || "").localeCompare(String(a[1]?.createdAt || ""))
    );
    merged.decks = Object.fromEntries(deckEntries.slice(0, MAX_DECKS));
  }

  const formEntries = Object.entries(merged.pendingForms);
  if (formEntries.length > MAX_PENDING_FORMS) {
    formEntries.sort((a, b) =>
      String(b[1]?.createdAt || "").localeCompare(String(a[1]?.createdAt || ""))
    );
    merged.pendingForms = Object.fromEntries(formEntries.slice(0, MAX_PENDING_FORMS));
  }

  atomicWriteJson(statePath, merged, 0o600);
  return merged;
}

export function updateState(dataDir, updater) {
  const current = loadState(dataDir);
  const next = updater(current) || current;
  return saveState(dataDir, next);
}

export function appendEvent(dataDir, event) {
  const { eventsPath } = getDataPaths(dataDir);
  fs.mkdirSync(path.dirname(eventsPath), { recursive: true });
  const record = {
    id: crypto.randomBytes(6).toString("hex"),
    ts: new Date().toISOString(),
    ...event,
  };
  fs.appendFileSync(eventsPath, JSON.stringify(record) + "\n", { mode: 0o600 });

  // Periodically trim if log grows past 2x MAX_EVENTS
  try {
    const stat = fs.statSync(eventsPath);
    if (stat.size > 160 * 1024) {
      const lines = fs.readFileSync(eventsPath, "utf8").split("\n").filter(Boolean);
      if (lines.length > MAX_EVENTS) {
        const trimmed = lines.slice(-MAX_EVENTS).join("\n") + "\n";
        const tmp = `${eventsPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, trimmed, { mode: 0o600 });
        fs.renameSync(tmp, eventsPath);
      }
    }
  } catch {
    // non-fatal
  }
  return record;
}

export function readEvents(dataDir, limit = 50) {
  const { eventsPath } = getDataPaths(dataDir);
  try {
    const lines = fs.readFileSync(eventsPath, "utf8").split("\n").filter(Boolean);
    const slice = lines.slice(-Math.max(1, Math.min(limit, MAX_EVENTS)));
    return slice
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .reverse(); // newest first
  } catch {
    return [];
  }
}

export function maskToken(token) {
  if (!token || typeof token !== "string") return "";
  if (token.length < 14) return "••••••••";
  return `${token.slice(0, 6)}••••••${token.slice(-4)}`;
}

export function sanitizeConfigForUi(config) {
  const envGemini = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const storedGemini = String(config.tts?.geminiApiKey || "").trim();
  return {
    ...config,
    botToken: undefined,
    hasToken: Boolean(config.botToken),
    botTokenMasked: maskToken(config.botToken),
    tts: {
      provider: config.tts?.provider || "auto",
      voice: config.tts?.voice || "auto",
      hasGeminiKey: Boolean(storedGemini || envGemini),
      geminiKeySource: storedGemini ? "stored" : envGemini ? "env" : "none",
      geminiKeyMasked: storedGemini ? maskToken(storedGemini) : envGemini ? "env:GEMINI_API_KEY" : "",
    },
  };
}

export function isConfigured(config) {
  return Boolean(config?.botToken && config.admins?.length > 0);
}

/**
 * Resolves effective voice reply behavior ("off" | "auto" | "always" | "only") for a route.
 */
export function resolveEffectiveVoiceMode(config, route = null) {
  const valid = new Set(["off", "auto", "always", "only"]);
  if (route?.voiceMode && valid.has(route.voiceMode)) {
    return route.voiceMode;
  }
  if (config?.events?.voiceReplyOnVoice === false && (!config?.events?.voiceReplyMode || config.events.voiceReplyMode === "auto")) {
    return "off";
  }
  const globalMode = config?.events?.voiceReplyMode;
  return valid.has(globalMode) ? globalMode : "auto";
}

export function isAdminUser(config, userId) {
  if (!userId || !config?.admins?.length) return false;
  const uid = String(userId);
  return config.admins.some((a) => String(a.id) === uid);
}

export function generatePairingCode(dataDir) {
  const code = crypto.randomBytes(4).toString("hex").toUpperCase(); // 8 hex chars (32-bit entropy)
  const now = Date.now();
  const pairing = {
    code,
    failedAttempts: 0,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 10 * 60 * 1000).toISOString(), // 10 min
  };
  updateState(dataDir, (s) => {
    s.pairing = pairing;
    return s;
  });
  return pairing;
}

export function isPairingValid(pairing, candidateCode) {
  if (!pairing?.code || !candidateCode) return false;
  if ((pairing.failedAttempts || 0) >= MAX_PAIRING_FAILURES) return false;
  if (Date.now() > Date.parse(pairing.expiresAt || 0)) return false;
  const expected = Buffer.from(pairing.code.toUpperCase(), "utf8");
  const actual = Buffer.from(String(candidateCode).trim().toUpperCase(), "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function recordFailedPairingAttempt(dataDir) {
  let lockedOut = false;
  updateState(dataDir, (s) => {
    if (!s.pairing) return s;
    s.pairing.failedAttempts = (s.pairing.failedAttempts || 0) + 1;
    if (s.pairing.failedAttempts >= MAX_PAIRING_FAILURES) {
      s.pairing = null;
      lockedOut = true;
    }
    return s;
  });
  return lockedOut;
}

export function createRouteId() {
  return `rt_${crypto.randomBytes(5).toString("hex")}`;
}

export function findRouteForTelegram(config, chatId, threadId = null) {
  const cid = String(chatId);
  const tid = threadId != null && threadId !== "" ? Number(threadId) : null;
  // Exact match on chatId + threadId first
  const exact = config.routes.find(
    (r) => String(r.chatId) === cid && (r.threadId ?? null) === tid
  );
  if (exact) return exact;
  // Fallback to general route for the same chatId if no threadId specified
  if (tid === null) {
    return config.routes.find((r) => String(r.chatId) === cid && r.threadId == null) || null;
  }
  return null;
}

export function findRouteForConversation(config, conversationId) {
  if (!conversationId) return null;
  return config.routes.find((r) => r.conversationId === conversationId) || null;
}

export function getPrimaryAdminChat(config) {
  const interactive = config.routes.find((r) => r.mode === "interactive");
  if (interactive) {
    return { chatId: String(interactive.chatId), threadId: interactive.threadId ?? null };
  }
  if (config.admins.length > 0) {
    return { chatId: String(config.admins[0].chatId || config.admins[0].id), threadId: null };
  }
  return null;
}

export function isQuietHours(config, now = new Date()) {
  const qh = config?.events?.quietHours;
  if (!qh?.enabled || !qh.start || !qh.end) return false;
  const parseMin = (hhmm) => {
    const [h, m] = String(hhmm).split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };
  const start = parseMin(qh.start);
  const end = parseMin(qh.end);
  if (start === null || end === null) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start <= end) {
    return cur >= start && cur < end;
  }
  // Wraps midnight (e.g. 23:00 -> 08:00)
  return cur >= start || cur < end;
}

/**
 * Poller lease coordination so Sidecar and MCP fallback NEVER clash (prevents Telegram 409 Conflict).
 */
export function isPidAlive(pid) {
  if (!pid || typeof pid !== "number" || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}

export function readPollerLock(dataDir) {
  const { lockPath } = getDataPaths(dataDir);
  const data = readJsonSafe(lockPath);
  if (!data) return null;
  const stale = Date.now() - (data.heartbeatAt || 0) > 45_000 || !isPidAlive(data.pid);
  return { ...data, alive: !stale };
}

export function acquirePollerLock(dataDir, owner) {
  const { lockPath } = getDataPaths(dataDir);
  const existing = readPollerLock(dataDir);
  if (existing && existing.alive && existing.pid !== process.pid) {
    // Sidecar always has priority over mcp-fallback
    if (!(owner === "sidecar" && existing.owner === "mcp-fallback")) {
      return false;
    }
  }
  atomicWriteJson(
    lockPath,
    {
      pid: process.pid,
      owner,
      acquiredAt: existing?.pid === process.pid ? existing.acquiredAt : Date.now(),
      heartbeatAt: Date.now(),
    },
    0o600
  );
  return true;
}

export function releasePollerLock(dataDir) {
  const { lockPath } = getDataPaths(dataDir);
  const existing = readJsonSafe(lockPath);
  if (existing && existing.pid === process.pid) {
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // ignore
    }
  }
}

/**
 * Scans CWD and up to 3 parent directories for a v1 .env containing TG_BOT_TOKEN.
 */
export function detectLegacyEnv(startDir = process.cwd()) {
  let current = path.resolve(startDir);
  for (let depth = 0; depth < 4; depth++) {
    const candidate = path.join(current, ".env");
    if (fs.existsSync(candidate)) {
      try {
        const parsed = parseDotEnv(fs.readFileSync(candidate, "utf8"));
        const token = parsed.TG_BOT_TOKEN || parsed.AGENT_TELEGRAM_BOT_TOKEN;
        const adminRaw = parsed.TG_ADMIN_IDS || parsed.TELEGRAM_ADMIN_IDS || "";
        const threadId = parsed.TG_THREAD_ID ? Number(parsed.TG_THREAD_ID) : null;
        if (token) {
          const adminIds = adminRaw
            .split(",")
            .map((s) => s.trim())
            .filter((s) => /^-?\d+$/.test(s));
          return {
            envPath: candidate,
            botToken: token,
            adminIds,
            threadId: Number.isFinite(threadId) ? threadId : null,
            uploadsDir: parsed.TG_UPLOADS_DIR || "",
          };
        }
      } catch {
        // ignore unreadable .env
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

export function parseDotEnv(content) {
  const out = {};
  for (const rawLine of String(content).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}
