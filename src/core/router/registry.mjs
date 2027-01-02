/**
 * Command & update middleware extension registry for the Telegram router.
 * Zero-dependency, in-memory registry supporting custom 0-token slash commands
 * and authorized update interceptors.
 */

export const BOT_COMMANDS = [
  { command: "menu", description: "Interactive control panel (Chats, Projects, Model, Voice)" },
  { command: "projects", description: "Pick Antigravity project for new chats & topics" },
  { command: "chats", description: "Browse & join Antigravity conversations (paginated)" },
  { command: "voice", description: "Voice reply mode (Auto, Always, Voice-Only, Off)" },
  { command: "model", description: "Switch AI model for this chat/topic" },
  { command: "new", description: "Start a new conversation (/new [title])" },
  { command: "leave", description: "Unsubscribe & detach from current conversation" },
  { command: "status", description: "Bridge status, active route & token savings" },
  { command: "bind", description: "Register this chat or forum topic as a route" },
  { command: "sync_topics", description: "Rename forum topics to match bound Antigravity chats" },
  { command: "mute", description: "Mute auto-replies without leaving" },
  { command: "unmute", description: "Unmute auto-replies" },
  { command: "help", description: "Show commands" },
];

const COMMAND_NAME_RE = /^[a-z0-9_]{1,32}$/;

/** @type {Map<string, { name: string, description: string, handler: Function }>} */
const customCommands = new Map();

/** @type {Set<Function>} */
const updateMiddlewares = new Set();

function normalizeCommandName(name, { strict = true } = {}) {
  if (typeof name !== "string") {
    if (strict) throw new TypeError("Command name must be a non-empty string");
    return null;
  }
  const normalized = name.trim().replace(/^\/+/, "").toLowerCase();
  if (!COMMAND_NAME_RE.test(normalized)) {
    if (strict) {
      throw new RangeError(
        `Invalid command name "${name}": must match /^[a-z0-9_]{1,32}$/ after stripping leading "/"`
      );
    }
    return null;
  }
  return normalized;
}

/**
 * Register a custom zero-token slash command handled locally by the router.
 * Returns an unsubscribe function that removes this exact registration.
 */
export function registerRouterCommand(name, handler, options = {}) {
  const normalized = normalizeCommandName(name, { strict: true });
  if (typeof handler !== "function") {
    throw new TypeError("Command handler must be a function");
  }
  const description =
    typeof options?.description === "string" && options.description.trim()
      ? options.description.trim()
      : "Custom command";

  const entry = { name: normalized, description, handler };
  customCommands.set(normalized, entry);

  return () => {
    if (customCommands.get(normalized) === entry) {
      customCommands.delete(normalized);
    }
  };
}

/**
 * Unregister a custom slash command by name.
 */
export function unregisterRouterCommand(name) {
  const normalized = normalizeCommandName(name, { strict: false });
  if (!normalized) return false;
  return customCommands.delete(normalized);
}

/**
 * Lookup a registered custom slash command by name.
 */
export function getRegisteredCommand(name) {
  const normalized = normalizeCommandName(name, { strict: false });
  if (!normalized) return null;
  return customCommands.get(normalized) || null;
}

/**
 * Return all built-in + custom Telegram BotCommand descriptors, deduplicated by `command`.
 */
export function getAllBotCommands() {
  const seen = new Set();
  const list = [];
  for (const item of BOT_COMMANDS) {
    if (seen.has(item.command)) continue;
    seen.add(item.command);
    list.push({ command: item.command, description: item.description });
  }
  for (const entry of customCommands.values()) {
    if (seen.has(entry.name)) continue;
    seen.add(entry.name);
    list.push({ command: entry.name, description: entry.description });
  }
  return list;
}

/**
 * Register a middleware function invoked on authorized inbound Telegram messages.
 * Returns an unsubscribe function.
 */
export function registerUpdateMiddleware(fn) {
  if (typeof fn !== "function") {
    throw new TypeError("Update middleware must be a function");
  }
  updateMiddlewares.add(fn);
  return () => {
    updateMiddlewares.delete(fn);
  };
}

/**
 * Unregister a previously registered update middleware function.
 */
export function unregisterUpdateMiddleware(fn) {
  return updateMiddlewares.delete(fn);
}

/**
 * Return a shallow copy of registered update middlewares in registration order.
 */
export function getRegisteredMiddlewares() {
  return Array.from(updateMiddlewares);
}

/**
 * Clear all registered custom commands and update middlewares (useful in tests).
 */
export function clearRouterExtensions() {
  customCommands.clear();
  updateMiddlewares.clear();
}
