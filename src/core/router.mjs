import { escapeHtml } from "./formatter.mjs";
import { decodeCompactFormSubmission } from "./smart-ui.mjs";
import { isAdminUser, loadConfig, loadState, updateState } from "./store.mjs";
import { sendMessage } from "./telegram-api.mjs";
import { handleCallbackQuery } from "./router/callbacks.mjs";
import { handleLocalCommand, handlePairing } from "./router/commands.mjs";
import { dispatchPromptToAgent, handleInboundMessageDispatch } from "./router/dispatch.mjs";
import { normalizeForumThreadId } from "./router/forum.mjs";
import { ensureRoute, extractCommand } from "./router/menus.mjs";
import { getRegisteredMiddlewares } from "./router/registry.mjs";

export {
  BOT_COMMANDS,
  clearRouterExtensions,
  getAllBotCommands,
  getRegisteredCommand,
  getRegisteredMiddlewares,
  registerRouterCommand,
  registerUpdateMiddleware,
  unregisterRouterCommand,
  unregisterUpdateMiddleware,
} from "./router/registry.mjs";

async function handleMiniAppFormSubmission(dataDir, config, msg, route, parsedCmd) {
  let formId = null;
  let submittedObj = null;

  if (parsedCmd.cmd === "start" && /^ui_([a-zA-Z0-9]+)_([A-Za-z0-9_-]+)$/.test(parsedCmd.arg)) {
    const [, fid, b64] = parsedCmd.arg.match(/^ui_([a-zA-Z0-9]+)_([A-Za-z0-9_-]+)$/);
    formId = fid;
    const arr = decodeCompactFormSubmission(b64);
    const pending = loadState(dataDir).pendingForms?.[fid];
    if (Array.isArray(arr) && pending?.fields) {
      submittedObj = Object.fromEntries(
        pending.fields.map((f, idx) => [f.name || f.label || `field_${idx}`, arr[idx]])
      );
    } else if (arr && typeof arr === "object") {
      submittedObj = arr;
    }
  } else if (/^form_([a-zA-Z0-9]+)$/.test(parsedCmd.cmd) && parsedCmd.arg) {
    formId = parsedCmd.cmd.slice(5);
    try {
      submittedObj = JSON.parse(parsedCmd.arg);
    } catch {
      submittedObj = { raw: parsedCmd.arg };
    }
  }

  if (!formId || !submittedObj) return null;

  const pending = loadState(dataDir).pendingForms?.[formId];
  updateState(dataDir, (s) => {
    if (s.pendingForms?.[formId]) {
      s.pendingForms[formId].status = "submitted";
      s.pendingForms[formId].values = submittedObj;
    }
    s.stats.localCommandsHandled += 1;
    return s;
  });
  await sendMessage(config.botToken, {
    chatId: msg.chat.id,
    threadId: msg.message_thread_id,
    text:
      `✅ <b>Form submitted:</b> ${escapeHtml(pending?.title || formId)}\n` +
      `<pre><code>${escapeHtml(JSON.stringify(submittedObj, null, 2))}</code></pre>`,
  });
  const targetConv = pending?.conversationId || route.conversationId;
  return dispatchPromptToAgent(
    dataDir,
    loadConfig(dataDir),
    { ...route, conversationId: targetConv },
    msg,
    `[Telegram Interactive Form "${pending?.title || formId}" submitted]:\n${JSON.stringify(submittedObj, null, 2)}`
  );
}

/**
 * Main entry point for every incoming Telegram update.
 */
export async function processTelegramUpdate(dataDir, update) {
  const config = loadConfig(dataDir);
  if (!config.botToken) return { handled: false };

  if (update.callback_query) {
    return handleCallbackQuery(dataDir, config, update.callback_query);
  }

  const msg = update.message;
  if (!msg) return { handled: false };

  const text = (msg.text || msg.caption || "").trim();
  const parsedCmd = extractCommand(text);

  // 1. Check 1-tap Deep-Link Pairing (/start pair_CODE or /pair CODE) BEFORE admin gate
  if (parsedCmd) {
    if (parsedCmd.cmd === "start" && /^pair[_-]([a-zA-Z0-9]+)$/i.test(parsedCmd.arg)) {
      const code = parsedCmd.arg.replace(/^pair[_-]/i, "");
      return handlePairing(dataDir, config, msg, code);
    }
    if (parsedCmd.cmd === "pair" && parsedCmd.arg) {
      return handlePairing(dataDir, config, msg, parsedCmd.arg);
    }
  }

  // 2. Security gate: block bot/anonymous senders and enforce paired admin auth
  if (!msg.from?.id || msg.from.is_bot) {
    return { handled: false, ignored: "bot_or_anonymous" };
  }
  const senderId = String(msg.from.id);
  if (!isAdminUser(config, senderId)) {
    return { handled: false, ignored: "unauthorized" };
  }

  if (!config.enabled) {
    return { handled: false, ignored: "disabled" };
  }

  // 3. Ensure route exists (auto-discovers DM, groups, and Forum Topics!)
  const route = ensureRoute(dataDir, msg);
  const chatId = String(msg.chat.id);
  const threadId = normalizeForumThreadId(msg);

  // 3a. Run registered update middlewares (strictly after bot-sender check & admin auth)
  const middlewares = getRegisteredMiddlewares();
  if (middlewares.length > 0) {
    const mwConfig = loadConfig(dataDir);
    for (const mw of middlewares) {
      const mwRes = await mw({ dataDir, config: mwConfig, update, msg, chatId, threadId, route });
      if (mwRes?.handled) {
        return { ...mwRes, handled: true, via: "middleware" };
      }
    }
  }

  // 3b. Handle zero-server Mini App form submissions (/start ui_<formId>_<b64> or /form_<formId> <json>)
  if (parsedCmd) {
    const formResult = await handleMiniAppFormSubmission(dataDir, config, msg, route, parsedCmd);
    if (formResult) return formResult;
  }

  // 4. Handle zero-token local slash commands (built-in + custom registered commands)
  if (parsedCmd) {
    const cmdResult = await handleLocalCommand(dataDir, loadConfig(dataDir), msg, route, parsedCmd);
    if (cmdResult?.handled) return cmdResult;
  }

  // 5. Handle route modes, rich media/albums, Capture Inbox, Reply-to-Route & agent dispatch
  return handleInboundMessageDispatch(dataDir, loadConfig(dataDir), update, msg, route, text);
}
