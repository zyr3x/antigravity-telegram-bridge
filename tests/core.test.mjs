import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  escapeHtml,
  markdownToTelegramHtml,
  splitMarkdownForTelegram,
} from "../src/core/formatter.mjs";
import {
  acquirePollerLock,
  createRouteId,
  findRouteForConversation,
  findRouteForTelegram,
  generatePairingCode,
  isPairingValid,
  isQuietHours,
  loadConfig,
  loadState,
  maskToken,
  parseDotEnv,
  readPollerLock,
  releasePollerLock,
  resolveEffectiveVoiceMode,
  updateConfig,
  updateState,
} from "../src/core/store.mjs";
import { extractLastAssistantTurn } from "../src/core/transcript.mjs";
import { processTelegramUpdate } from "../src/core/router.mjs";
import { downloadAttachment, redactToken, sendMedia } from "../src/core/telegram-api.mjs";
import {
  cleanAgentApiError,
  createAntigravityConversation,
  parseAgyModelsOutput,
  resolveAgentApiInvocation,
  sendToAntigravityConversation,
} from "../src/core/agentapi.mjs";
import { stripMarkdownForSpeech, synthesizeSpeech } from "../src/core/tts.mjs";
import {
  analyzeAssistantReply,
  buildDeckKeyboard,
  buildViewerUrl,
  decodeUiFragment,
  encodeUiFragment,
  parseUnifiedDiffFiles,
} from "../src/core/smart-ui.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tg-bridge-test-"));
}

test("formatter: escapes raw HTML and converts markdown safely", () => {
  const md = [
    "## Deploy Report",
    "",
    "Check **status** and *metrics* where `x < 5 && y > 2`.",
    "Link: [Docs](https://example.com/a?x=1&y=2) and local [app.js](file:///tmp/app.js).",
    "",
    "```js",
    "if (a < b && c > 0) console.log('ok');",
    "```",
  ].join("\n");

  const html = markdownToTelegramHtml(md);
  assert.match(html, /<b>Deploy Report<\/b>/);
  assert.match(html, /<b>status<\/b>/);
  assert.match(html, /<i>metrics<\/i>/);
  assert.match(html, /<code>x &lt; 5 &amp;&amp; y &gt; 2<\/code>/);
  assert.match(html, /<a href="https:\/\/example\.com\/a\?x=1&amp;y=2">Docs<\/a>/);
  assert.match(html, /<code>app\.js<\/code>/);
  assert.doesNotMatch(html, /file:\/\//);
  assert.match(html, /<pre><code class="language-js">if \(a &lt; b &amp;&amp; c &gt; 0\)/);
  assert.equal(escapeHtml("<script>&"), "&lt;script&gt;&amp;");
});

test("formatter: splits long markdown cleanly below 4096 chars with balanced code fences", () => {
  const bigCode = "```python\n" + Array.from({ length: 260 }, (_, i) => `print("line_${i}_<ok>")`).join("\n") + "\n```";
  const chunks = splitMarkdownForTelegram(bigCode, 3900);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 3900, `Chunk too long: ${chunk.length}`);
    const opens = (chunk.match(/<pre>/g) || []).length;
    const closes = (chunk.match(/<\/pre>/g) || []).length;
    assert.equal(opens, closes, "Unbalanced <pre> tags in split chunk");
  }
});

test("store: atomic config, pairing TTL, multi-chat & forum topic resolution, quiet hours", () => {
  const dir = makeTmpDir();
  try {
    const pairing = generatePairingCode(dir);
    assert.equal(pairing.code.length, 8);
    assert.equal(isPairingValid(pairing, pairing.code.toLowerCase()), true);
    assert.equal(isPairingValid(pairing, "WRONG1"), false);
    assert.equal(
      isPairingValid({ ...pairing, expiresAt: new Date(Date.now() - 1000).toISOString() }, pairing.code),
      false
    );

    const r1 = createRouteId();
    const r2 = createRouteId();
    updateConfig(dir, (c) => {
      c.botToken = "7123456789:AAHabcdefghijklmnop123456";
      c.routes.push(
        { id: r1, label: "DM", chatId: "111", threadId: null, mode: "interactive", conversationId: "conv-1" },
        { id: r2, label: "#backend", chatId: "-100999", threadId: 42, mode: "interactive", conversationId: "conv-2" }
      );
      return c;
    });

    const cfg = loadConfig(dir);
    assert.equal(maskToken(cfg.botToken), "712345••••••3456");
    assert.equal(findRouteForTelegram(cfg, "111", null)?.id, r1);
    assert.equal(findRouteForTelegram(cfg, "-100999", 42)?.id, r2);
    assert.equal(findRouteForTelegram(cfg, "-100999", 99), null);
    assert.equal(findRouteForConversation(cfg, "conv-2")?.id, r2);

    // Midnight-wrapping quiet hours (23:00 -> 08:00)
    const qhCfg = { events: { quietHours: { enabled: true, start: "23:00", end: "08:00" } } };
    assert.equal(isQuietHours(qhCfg, new Date("2026-12-26T23:30:00")), true);
    assert.equal(isQuietHours(qhCfg, new Date("2026-12-26T07:15:00")), true);
    assert.equal(isQuietHours(qhCfg, new Date("2026-12-26T14:00:00")), false);

    // Poller lock coordination
    assert.equal(acquirePollerLock(dir, "sidecar"), true);
    assert.equal(readPollerLock(dir)?.alive, true);
    releasePollerLock(dir);
    assert.equal(readPollerLock(dir), null);

    // Legacy .env parser
    const parsed = parseDotEnv('# comment\nTG_BOT_TOKEN="123:ABC"\nTG_ADMIN_IDS=111,222\n');
    assert.equal(parsed.TG_BOT_TOKEN, "123:ABC");
    assert.equal(parsed.TG_ADMIN_IDS, "111,222");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("transcript: extracts latest assistant response and resolves truncated_fields from transcript_full.jsonl", () => {
  const dir = makeTmpDir();
  try {
    const compact = path.join(dir, "transcript.jsonl");
    const full = path.join(dir, "transcript_full.jsonl");

    fs.writeFileSync(
      compact,
      [
        JSON.stringify({ step_index: 1, type: "USER_INPUT", content: "Old question" }),
        JSON.stringify({ step_index: 2, type: "PLANNER_RESPONSE", content: "Old reply" }),
        JSON.stringify({ step_index: 3, type: "USER_INPUT", content: "New question" }),
        JSON.stringify({
          step_index: 4,
          type: "PLANNER_RESPONSE",
          model: "gemini-4",
          content: "Truncated...",
          truncated_fields: ["content"],
          input_tokens: 100,
          output_tokens: 50,
        }),
      ].join("\n") + "\n"
    );

    fs.writeFileSync(
      full,
      JSON.stringify({
        step_index: 4,
        type: "PLANNER_RESPONSE",
        model: "gemini-4",
        content: "Full complete assistant response with details!",
      }) + "\n"
    );

    const turn = extractLastAssistantTurn(compact);
    assert.equal(turn.stepIndex, 4);
    assert.equal(turn.content, "Full complete assistant response with details!");
    assert.equal(turn.outputTokens, 50);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("hook-runner: zero token injection for unbound sessions, 1-line hint for bound sessions", () => {
  const dir = makeTmpDir();
  try {
    const hookScript = path.join(ROOT, "scripts", "hook-runner.mjs");
    const env = { ...process.env, TG_BRIDGE_DATA_DIR: dir };

    // Unbound session -> empty {}
    const out1 = execFileSync("node", [hookScript, "session-start"], {
      input: JSON.stringify({ conversationId: "conv-unbound", cwd: "/tmp/demo", modelName: "flash" }),
      env,
      encoding: "utf8",
    });
    assert.deepEqual(JSON.parse(out1), {});
    assert.ok(loadState(dir).sessions["conv-unbound"]);

    // Bound session -> concise 1-line systemMessage
    updateConfig(dir, (c) => {
      c.routes.push({
        id: "rt_1",
        label: "#backend",
        chatId: "-100123",
        threadId: 7,
        mode: "interactive",
        conversationId: "conv-bound",
      });
      return c;
    });
    const out2 = execFileSync("node", [hookScript, "session-start"], {
      input: JSON.stringify({ conversationId: "conv-bound", cwd: "/tmp/backend", modelName: "pro" }),
      env,
      encoding: "utf8",
    });
    const parsed2 = JSON.parse(out2);
    assert.equal(parsed2.injectSteps.length, 1);
    assert.match(parsed2.injectSteps[0].systemMessage.systemMessage, /#backend/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mcp-server: stdio MCP protocol exposes 5 tools (1 app-only) and 2 valid ui:// MCP App resources", async () => {
  const dir = makeTmpDir();
  const serverPath = path.join(ROOT, "scripts", "mcp-server.mjs");

  const proc = spawn("node", [serverPath, "--data-dir", dir], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, TG_BRIDGE_DATA_DIR: dir },
  });

  const pending = new Map();
  let buf = "";
  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.id != null && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    }
  });

  const rpc = (id, method, params = {}) =>
    new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`RPC timeout: ${method}`)), 8000);
      pending.set(id, (msg) => {
        clearTimeout(t);
        resolve(msg);
      });
      proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });

  try {
    const init = await rpc(1, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {
        extensions: {
          "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] },
        },
      },
      clientInfo: { name: "test-client", version: "1.0.0" },
    });
    assert.equal(init.result.serverInfo.name, "telegram-bridge");
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

    const toolsRes = await rpc(2, "tools/list");
    const tools = toolsRes.result.tools;
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["open_dashboard", "telegram_ask", "telegram_routes", "telegram_send", "telegram_ui", "ui_action"]);

    const dashTool = tools.find((t) => t.name === "open_dashboard");
    assert.equal(dashTool.title, "Telegram Bridge");
    assert.equal(dashTool._meta.ui.resourceUri, "ui://telegram-bridge/dashboard.html");
    assert.equal(dashTool._meta["com.google.antigravity/ui"].entrypoints.length, 2);
    assert.deepEqual(
      dashTool._meta["com.google.antigravity/ui"].entrypoints.map((e) => e.title),
      ["Telegram Bridge", "Telegram Bridge"]
    );

    const uiActionTool = tools.find((t) => t.name === "ui_action");
    assert.deepEqual(uiActionTool._meta.ui.visibility, ["app"]);

    const resList = await rpc(3, "resources/list");
    assert.equal(resList.result.resources.length, 2);

    const dashHtml = await rpc(4, "resources/read", { uri: "ui://telegram-bridge/dashboard.html" });
    const content = dashHtml.result.contents[0];
    assert.equal(content.mimeType, "text/html;profile=mcp-app");
    assert.ok(content.text.includes("Telegram Bridge"));
    assert.ok(!content.text.includes("/* __INLINE_JS__ */"), "Dashboard JS was not inlined!");
    assert.ok(!content.text.includes("/* __INLINE_CSS__ */"), "Dashboard CSS was not inlined!");

    const snap = await rpc(5, "tools/call", {
      name: "ui_action",
      arguments: { action: "get_snapshot" },
    });
    assert.equal(snap.result.structuredContent.ok, true);
    assert.equal(snap.result.structuredContent.snapshot.configured, false);
  } finally {
    proc.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("router: 1-tap pairing, unauthorized block, 0-token local /ping, capture_only inbox, and decision callback", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const sentCalls = [];
  globalThis.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    const body = init?.body ? JSON.parse(init.body) : null;
    sentCalls.push({ method, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: sentCalls.length + 100 } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    updateConfig(dir, (c) => {
      c.botToken = "7123456:AAHmocktoken123456";
      c.botInfo = { id: 7123456, username: "test_bridge_bot", first_name: "TestBot" };
      return c;
    });
    const pairing = generatePairingCode(dir);

    // 1. Unauthorized message before pairing is ignored
    const ign = await processTelegramUpdate(dir, {
      update_id: 1,
      message: {
        message_id: 10,
        chat: { id: 999, type: "private" },
        from: { id: 999, first_name: "Stranger" },
        text: "hello",
      },
    });
    assert.equal(ign.ignored, "unauthorized");

    // 2. 1-tap deep-link pairing succeeds & registers admin + route + commands
    const paired = await processTelegramUpdate(dir, {
      update_id: 2,
      message: {
        message_id: 11,
        chat: { id: 555, type: "private", username: "alex" },
        from: { id: 555, first_name: "Alex", username: "alex" },
        text: `/start pair_${pairing.code}`,
      },
    });
    assert.equal(paired.paired, true);
    assert.equal(loadConfig(dir).admins.length, 1);
    assert.equal(loadConfig(dir).routes.length, 1);
    assert.ok(sentCalls.some((c) => c.method === "setMyCommands"));

    // 3. Zero-token local /ping command
    const ping = await processTelegramUpdate(dir, {
      update_id: 3,
      message: {
        message_id: 12,
        chat: { id: 555, type: "private", username: "alex" },
        from: { id: 555, first_name: "Alex", username: "alex" },
        text: "/ping",
      },
    });
    assert.equal(ping.localCommand, "ping");
    assert.ok(loadState(dir).stats.estimatedTokensSaved > 0);

    // 4. capture_only mode records item in inbox with 0 agent calls
    updateConfig(dir, (c) => {
      c.routes[0].mode = "capture_only";
      return c;
    });
    const cap = await processTelegramUpdate(dir, {
      update_id: 4,
      message: {
        message_id: 13,
        chat: { id: 555, type: "private", username: "alex" },
        from: { id: 555, first_name: "Alex", username: "alex" },
        text: "Client wants dark mode on checkout",
      },
    });
    assert.equal(cap.captured, true);
    assert.equal(loadState(dir).inbox.length, 1);
    assert.equal(loadState(dir).inbox[0].text, "Client wants dark mode on checkout");

    // 5. Shared group chat with mentionOnly ignores non-mention chatter and strips @bot_username on mention
    updateConfig(dir, (c) => {
      c.routes.push({
        id: "rt_grp",
        label: "Team Group",
        chatId: "-100777",
        threadId: null,
        chatType: "supergroup",
        mode: "capture_only",
        mentionOnly: true,
      });
      return c;
    });
    const grpIgnored = await processTelegramUpdate(dir, {
      update_id: 14,
      message: {
        message_id: 30,
        chat: { id: -100777, type: "supergroup", title: "Team Group" },
        from: { id: 555, first_name: "Alex", username: "alex" },
        text: "Hey team, lunch at 1pm?",
      },
    });
    assert.equal(grpIgnored.ignored, "group_mention_required");

    const grpMention = await processTelegramUpdate(dir, {
      update_id: 15,
      message: {
        message_id: 31,
        chat: { id: -100777, type: "supergroup", title: "Team Group" },
        from: { id: 555, first_name: "Alex", username: "alex" },
        text: "@test_bridge_bot triage the auth timeout",
      },
    });
    assert.equal(grpMention.captured, true);
    assert.equal(loadState(dir).inbox[0].text, "triage the auth timeout");
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sidecar-daemon: boots cleanly in unconfigured idle mode and shuts down on SIGTERM", async () => {
  const dir = makeTmpDir();
  const daemonPath = path.join(ROOT, "scripts", "sidecar-daemon.mjs");
  const proc = spawn("node", [daemonPath, "--data-dir", dir], {
    env: { ...process.env, TG_BRIDGE_DATA_DIR: dir },
    stdio: "ignore",
  });

  try {
    await new Promise((r) => setTimeout(r, 450));
    const st = loadState(dir);
    assert.equal(st.daemon.status, "unconfigured");
    assert.equal(st.daemon.pid, proc.pid);

    const exitCode = await new Promise((resolve) => {
      proc.once("exit", (code) => resolve(code));
      proc.kill("SIGTERM");
    });
    assert.equal(exitCode, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("security: redacts bot tokens in errors, locks out pairing brute-force, blocks bot senders", async () => {
  const secretToken = "7123456789:AAHsuperSecretToken9999999";
  const leaked = `fetch failed: https://api.telegram.org/bot${secretToken}/getUpdates`;
  assert.doesNotMatch(redactToken(leaked, secretToken), /AAHsuperSecret/);
  assert.match(redactToken(leaked, secretToken), /\[REDACTED\]/);

  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  try {
    updateConfig(dir, (c) => {
      c.botToken = secretToken;
      c.botInfo = { id: 7123456789, username: "sec_bot", first_name: "SecBot" };
      return c;
    });
    const pairing = generatePairingCode(dir);

    // Bot accounts cannot pair even with valid code
    const botAttempt = await processTelegramUpdate(dir, {
      update_id: 100,
      message: {
        message_id: 1,
        chat: { id: 123, type: "private" },
        from: { id: 123, is_bot: true, first_name: "EvilBot" },
        text: `/start pair_${pairing.code}`,
      },
    });
    assert.equal(botAttempt.ignored, "bot_or_anonymous");

    // 5 wrong attempts invalidate the pairing code permanently
    for (let i = 1; i <= 5; i++) {
      await processTelegramUpdate(dir, {
        update_id: 100 + i,
        message: {
          message_id: 1 + i,
          chat: { id: 777, type: "private" },
          from: { id: 777, first_name: "Attacker" },
          text: `/start pair_DEAD000${i}`,
        },
      });
    }
    assert.equal(loadState(dir).pairing, null);

    // Even valid code is now rejected after lockout
    const afterLock = await processTelegramUpdate(dir, {
      update_id: 200,
      message: {
        message_id: 20,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Legit" },
        text: `/start pair_${pairing.code}`,
      },
    });
    assert.equal(afterLock.paired, false);
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("agentapi: parses live agy models CLI output cleanly including spinner frames", () => {
  const sample =
    "\r⠋ Fetching available models...\r⠙ Fetching available models...\rgemini-4-neon-high            Gemini Neon (High)\n" +
    "gemini-pro-orchestrator-neon  Orchestrator (Neon)\n" +
    "claude-sonnet-5-5-high        Claude Sonnet 5.5 (High)\n";
  const parsed = parseAgyModelsOutput(sample);
  assert.equal(parsed.length, 4);
  assert.deepEqual(parsed[0], { value: "inherit", label: "Auto (App Default)" });
  assert.deepEqual(parsed[1], { value: "gemini-4-neon-high", label: "Gemini Neon (High)" });
  assert.deepEqual(parsed[2], { value: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)" });
  assert.deepEqual(parsed[3], { value: "claude-sonnet-5-5-high", label: "Claude Sonnet 5.5 (High)" });
});

test("agentapi: prepends 'agentapi' subcommand for ANTIGRAVITY_AGENTAPI_EXE language_server and handles JSON errors", async () => {
  const dir = makeTmpDir();
  const origExe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  const fakeLs = path.join(dir, "language_server");
  const argsLog = path.join(dir, "args.jsonl");
  fs.writeFileSync(
    fakeLs,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(argsLog)}, JSON.stringify(args) + "\\n");
if (args[0] !== "agentapi") {
  console.error("ERROR: logging before google.Init: Starting language server process");
  process.exit(2);
}
if (args.includes("--as-user")) {
  console.log(JSON.stringify({ response: {}, error: "--as-user can only be used by a sidecar" }));
  process.exit(0);
}
console.log(JSON.stringify({ response: { sendMessage: { recipientId: args[args.length - 2] } } }));
`,
    { mode: 0o755 }
  );

  try {
    process.env.ANTIGRAVITY_AGENTAPI_EXE = fakeLs;
    const inv = resolveAgentApiInvocation();
    assert.equal(inv.file, fakeLs);
    assert.deepEqual(inv.prefixArgs, ["agentapi"]);

    const res = await sendToAntigravityConversation({
      conversationId: "b50df3a1-7fd7-41d6-965d-39ae17b459ed",
      content: "что еще умеешь ?",
      asUser: true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.via, "agentapi-agent");

    const calls = fs
      .readFileSync(argsLog, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.equal(calls.length, 2);
    assert.equal(calls[0][0], "agentapi");
    assert.ok(calls[0].includes("--as-user"));
    assert.equal(calls[1][0], "agentapi");
    assert.ok(!calls[1].includes("--as-user"));

    assert.equal(
      cleanAgentApiError("ERROR: logging before google.Init: I1226 server.go\nReal failure"),
      "Real failure"
    );
  } finally {
    if (origExe === undefined) delete process.env.ANTIGRAVITY_AGENTAPI_EXE;
    else process.env.ANTIGRAVITY_AGENTAPI_EXE = origExe;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("menu & voice controls: paginated /chats with Prev/Next/Back in-place edits and /voice mode switching", async () => {
  assert.equal(resolveEffectiveVoiceMode({ events: { voiceReplyMode: "auto" } }, { voiceMode: "off" }), "off");
  assert.equal(resolveEffectiveVoiceMode({ events: { voiceReplyMode: "always" } }, { voiceMode: "inherit" }), "always");

  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origLs = process.env.ANTIGRAVITY_LS_ADDRESS;
  delete process.env.ANTIGRAVITY_LS_ADDRESS;

  const tgCalls = [];
  globalThis.fetch = async (reqUrl, init) => {
    const method = String(reqUrl).split("/").pop();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    tgCalls.push({ method, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 400 } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    updateConfig(dir, (c) => {
      c.botToken = "7123456:AAHmocktoken123456";
      c.botInfo = { id: 7123456, username: "test_bridge_bot", first_name: "TestBot" };
      c.admins = [{ id: "555", chatId: "555", username: "alex", firstName: "Alex" }];
      c.routes = [
        {
          id: "rt_1",
          label: "DM",
          chatId: "555",
          threadId: null,
          chatType: "private",
          mode: "interactive",
          voiceMode: "inherit",
          autoReply: true,
        },
      ];
      return c;
    });

    // Seed 9 sessions so /chats spans 2 pages (6 on page 1, 3 on page 2)
    updateState(dir, (s) => {
      for (let i = 1; i <= 9; i++) {
        const id = `conv-000${i}-aaaa`;
        s.sessions[id] = {
          id,
          title: `Project Chat #${i}`,
          status: "idle",
          lastActiveAt: `2026-12-26T10:0${i}:00Z`,
        };
      }
      return s;
    });

    // 1. /chats sends page 1/2 with Next ▶ and ⬅️ Back buttons
    await processTelegramUpdate(dir, {
      update_id: 700,
      message: {
        message_id: 90,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        text: "/chats",
      },
    });
    const chatsSend = tgCalls.find((c) => c.method === "sendMessage");
    assert.match(chatsSend.body.text, /page 1\/2/);
    const cbsPage1 = chatsSend.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
    assert.ok(cbsPage1.includes("chpg:1"), "Page 1 must include Next ▶ (chpg:1)");
    assert.ok(cbsPage1.includes("act:menu"), "Chats picker must include ⬅️ Back (act:menu)");

    // 2. Tapping Next ▶ (chpg:1) edits message in-place to page 2/2 with ◀ Prev
    tgCalls.length = 0;
    await processTelegramUpdate(dir, {
      update_id: 701,
      callback_query: {
        id: "cb_pg2",
        from: { id: 555, first_name: "Alex" },
        message: { message_id: 400, chat: { id: 555, type: "private" } },
        data: "chpg:1",
      },
    });
    const editPg2 = tgCalls.find((c) => c.method === "editMessageText");
    assert.ok(editPg2, "chpg:1 must edit message in place");
    assert.match(editPg2.body.text, /page 2\/2/);
    const cbsPage2 = editPg2.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
    assert.ok(cbsPage2.includes("chpg:0"), "Page 2 must include ◀ Prev (chpg:0)");

    // 3. Tapping ⬅️ Back (act:menu) edits in-place back to Main Control Menu
    tgCalls.length = 0;
    await processTelegramUpdate(dir, {
      update_id: 702,
      callback_query: {
        id: "cb_back",
        from: { id: 555, first_name: "Alex" },
        message: { message_id: 400, chat: { id: 555, type: "private" } },
        data: "act:menu",
      },
    });
    const editMenu = tgCalls.find((c) => c.method === "editMessageText");
    assert.ok(editMenu, "act:menu must edit message in place");
    assert.match(editMenu.body.text, /Bridge for Telegram v2\.4/);

    // 4. Tapping vc:off disables voice replies for this route
    tgCalls.length = 0;
    await processTelegramUpdate(dir, {
      update_id: 703,
      callback_query: {
        id: "cb_vcoff",
        from: { id: 555, first_name: "Alex" },
        message: { message_id: 400, chat: { id: 555, type: "private" } },
        data: "vc:off",
      },
    });
    assert.equal(loadConfig(dir).routes[0].voiceMode, "off");
  } finally {
    globalThis.fetch = origFetch;
    if (origLs !== undefined) process.env.ANTIGRAVITY_LS_ADDRESS = origLs;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("voice & tts: normalizes Telegram .oga voice to .ogg, recovers from stale projectId, and synthesizes/sends voice", async () => {
  // 1. stripMarkdownForSpeech removes code refs, URLs, and template markers
  const spoken = stripMarkdownForSpeech(
    "## 📍 ANSWER\n- **Голос работает:** входящие `.oga` сохраняются как `.ogg`.\n- **Ref:** [tts.mjs#L1-L50](file:///tmp/tts.mjs#L1-L50)\n- **Docs:** [SKILL.md#L1-L10](file:///tmp/SKILL.md)"
  );
  assert.match(spoken, /^Голос работает: входящие \.oga сохраняются как \.ogg\./);
  assert.doesNotMatch(spoken, /file:\/\/|tts\.mjs#L1|SKILL\.md/);

  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origExe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  const origProj = process.env.ANTIGRAVITY_PROJECT_ID;

  try {
    // 2. Stale/deleted ANTIGRAVITY_PROJECT_ID auto-recovery in createAntigravityConversation
    const fakeLs = path.join(dir, "language_server");
    fs.writeFileSync(
      fakeLs,
      `#!/usr/bin/env node
if (process.env.ANTIGRAVITY_PROJECT_ID === "deleted-proj-404") {
  console.log(JSON.stringify({ response: {}, error: 'not_found: project "deleted-proj-404" not found' }));
  process.exit(0);
}
console.log(JSON.stringify({ response: { newConversation: { conversationId: "99999999-8888-7777-6666-555555555555" } } }));
`,
      { mode: 0o755 }
    );
    process.env.ANTIGRAVITY_AGENTAPI_EXE = fakeLs;
    process.env.ANTIGRAVITY_PROJECT_ID = "deleted-proj-404";

    const created = await createAntigravityConversation({ prompt: "voice test" });
    assert.equal(created.ok, true);
    assert.equal(created.conversationId, "99999999-8888-7777-6666-555555555555");

    // 3. Telegram .oga voice download normalizes to .ogg + sendMedia("voice") hits sendVoice + Gemini 3.8 TTS REST decoding
    const calledMethods = [];
    // Minimal valid 44-byte RIFF PCM WAV header + 160 zero samples so ffmpeg (if present) can transcode cleanly
    const wavHeader = Buffer.alloc(44 + 320);
    wavHeader.write("RIFF", 0);
    wavHeader.writeUInt32LE(36 + 320, 4);
    wavHeader.write("WAVEfmt ", 8);
    wavHeader.writeUInt32LE(16, 16);
    wavHeader.writeUInt16LE(1, 20); // PCM
    wavHeader.writeUInt16LE(1, 22); // mono
    wavHeader.writeUInt32LE(24000, 24);
    wavHeader.writeUInt32LE(48000, 28);
    wavHeader.writeUInt16LE(2, 32);
    wavHeader.writeUInt16LE(16, 34);
    wavHeader.write("data", 36);
    wavHeader.writeUInt32LE(320, 40);

    globalThis.fetch = async (reqUrl) => {
      const u = String(reqUrl);
      if (u.endsWith("/getFile")) {
        return new Response(JSON.stringify({ ok: true, result: { file_path: "voice/file_907.oga" } }), { status: 200 });
      }
      if (u.includes("/file/bot")) {
        return new Response(Buffer.from("OggS-mock-opus"), { status: 200 });
      }
      if (u.includes("generativelanguage.googleapis.com/v1beta/interactions")) {
        return new Response(
          JSON.stringify({
            steps: [
              {
                type: "model_output",
                content: [{ type: "audio", data: wavHeader.toString("base64") }],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (u.includes("api.telegram.org")) {
        calledMethods.push(u.split("/").pop());
        return new Response(JSON.stringify({ ok: true, result: { message_id: 950 } }), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${u}`);
    };

    const dl = await downloadAttachment(
      "7123456:AAHmock",
      { voice: { file_id: "AwACAgIAAxkBAA1234", file_size: 2048, duration: 6 } },
      path.join(dir, "uploads")
    );
    assert.ok(dl.localPath.endsWith(".ogg"), `Expected .ogg extension, got ${dl.localPath}`);
    assert.equal(dl.duration, 6);

    const synth = await synthesizeSpeech({
      text: "Привет из Gemini TTS",
      voice: "Kore",
      config: { tts: { provider: "gemini", geminiApiKey: "AIzaMockKey1234567890" } },
      workDir: dir,
    });
    assert.equal(synth.ok, true);
    assert.equal(synth.engine, "gemini-3.8-flash-tts");
    assert.ok(fs.existsSync(synth.path));

    const sent = await sendMedia("7123456:AAHmock", "voice", {
      chatId: "182609777",
      filePath: dl.localPath,
    });
    assert.equal(sent.ok, true);
    assert.ok(calledMethods.includes("sendVoice"), "mediaType='voice' must call Telegram sendVoice API");
  } finally {
    globalThis.fetch = origFetch;
    if (origExe === undefined) delete process.env.ANTIGRAVITY_AGENTAPI_EXE;
    else process.env.ANTIGRAVITY_AGENTAPI_EXE = origExe;
    if (origProj === undefined) delete process.env.ANTIGRAVITY_PROJECT_ID;
    else process.env.ANTIGRAVITY_PROJECT_ID = origProj;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("smart-ui & router: zero-server DEFLATE URL codec, smart reply detection, deck pagination, and Mini App form return", async () => {
  // 1. Round-trip DEFLATE + base64url #p=... codec
  const payload = {
    kind: "table",
    title: "Service Latency",
    data: {
      columns: ["Service", "P95 ms"],
      rows: [
        ["auth-api", 18],
        ["billing-worker", 42],
      ],
    },
  };
  const encoded = encodeUiFragment(payload);
  assert.deepEqual(decodeUiFragment(encoded), payload);
  const url = buildViewerUrl(payload);
  assert.ok(url.includes("#p="), "Viewer URL must place compressed payload in #hash fragment");

  // 2. Smart reply pattern detection (Plan, Clarify options, Change with Git Diff)
  const planCheck = analyzeAssistantReply("## 📋 PLAN: Upgrade Router\n- Step 1\n- Step 2");
  assert.equal(planCheck.kind, "plan");
  assert.equal(planCheck.isPlan, true);

  const clarifyCheck = analyzeAssistantReply(
    "## ❓ CLARIFY\n- **Option A:** Keep SQLite local\n- **Option B:** Use Postgres pool"
  );
  assert.equal(clarifyCheck.kind, "clarify");
  assert.equal(clarifyCheck.options.length, 2);
  assert.match(clarifyCheck.options[0].buttonText, /^Option A:/);

  const changeCheck = analyzeAssistantReply("## 📝 CHANGE\n**Files:**\n- router.mjs", { hasCwd: true });
  assert.equal(changeCheck.isChange, true);

  // 3. Deck inline keyboard builder (pagination + Plan + Diff + .md download)
  const deck = {
    id: "dk99",
    pages: ["<b>Page 1</b>", "<b>Page 2</b>"],
    rawMarkdown: "# Full Doc",
    cwd: "/tmp/repo",
    smart: { isPlan: true, isChange: true, options: [] },
  };
  const kb0 = buildDeckKeyboard(deck, 0);
  const flatCbs = kb0.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(flatCbs.includes("sui:pg:dk99:1"));
  assert.ok(flatCbs.includes("sui:plan_ok:dk99"));
  assert.ok(flatCbs.includes("sui:diff:dk99"));
  assert.ok(flatCbs.includes("sui:dl:dk99"));

  // 4. Unified git diff parser
  const parsedDiff = parseUnifiedDiffFiles(
    "diff --git a/src/app.mjs b/src/app.mjs\nindex 111..222 100644\n--- a/src/app.mjs\n+++ b/src/app.mjs\n@@ -1,2 +1,3 @@\n const a = 1;\n+const b = 2;\n-const old = 0;"
  );
  assert.equal(parsedDiff.length, 1);
  assert.equal(parsedDiff[0].name, "src/app.mjs");
  assert.equal(parsedDiff[0].additions, 1);
  assert.equal(parsedDiff[0].deletions, 1);

  // 5. Router integration: 0-token pagination flip (sui:pg) + Mini App form submission (/start ui_<id>_<b64>)
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origLs = process.env.ANTIGRAVITY_LS_ADDRESS;
  const origCsrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  const origExe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  const mockExe = path.join(dir, "mock-agentapi");
  fs.writeFileSync(mockExe, "#!/usr/bin/env node\nconsole.log('11111111-2222-3333-4444-555555555555');\n", {
    mode: 0o755,
  });
  process.env.ANTIGRAVITY_AGENTAPI_EXE = mockExe;
  process.env.ANTIGRAVITY_LS_ADDRESS = "127.0.0.1:9";
  process.env.ANTIGRAVITY_CSRF_TOKEN = "mock-csrf";
  const tgCalls = [];
  globalThis.fetch = async (reqUrl, init) => {
    const u = String(reqUrl);
    if (u.includes("api.telegram.org")) {
      const method = u.split("/").pop();
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      tgCalls.push({ method, body });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 301 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    // Simulate local Antigravity Connect RPC response instantaneously
    return new Response(JSON.stringify({ conversationId: "11111111-2222-3333-4444-555555555555" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    updateConfig(dir, (c) => {
      c.botToken = "7123456:AAHmocktoken123456";
      c.botInfo = { id: 7123456, username: "test_bridge_bot", first_name: "TestBot" };
      c.admins = [{ id: "555", chatId: "555", username: "alex", firstName: "Alex" }];
      c.routes = [
        {
          id: "rt_1",
          label: "DM",
          chatId: "555",
          threadId: null,
          chatType: "private",
          mode: "interactive",
          conversationId: "11111111-2222-3333-4444-555555555555",
          autoReply: true,
          liveProgress: false,
        },
      ];
      return c;
    });

    updateState(dir, (s) => {
      s.decks.dk99 = deck;
      s.pendingForms.f42 = {
        id: "f42",
        title: "Deploy Config",
        conversationId: "11111111-2222-3333-4444-555555555555",
        fields: [
          { name: "env", label: "Env" },
          { name: "canary", label: "Canary" },
        ],
        status: "pending",
      };
      return s;
    });

    await processTelegramUpdate(dir, {
      update_id: 500,
      callback_query: {
        id: "cb_1",
        from: { id: 555, first_name: "Alex" },
        message: { message_id: 77, chat: { id: 555, type: "private" } },
        data: "sui:pg:dk99:1",
      },
    });

    const editCall = tgCalls.find((c) => c.method === "editMessageText");
    assert.ok(editCall, "sui:pg must edit message in place at 0 tokens");
    assert.equal(editCall.body.text, "<b>Page 2</b>");

    const formValuesB64 = Buffer.from(JSON.stringify(["staging", true]), "utf8").toString("base64url");
    await processTelegramUpdate(dir, {
      update_id: 501,
      message: {
        message_id: 78,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        text: `/start ui_f42_${formValuesB64}`,
      },
    });

    const savedForm = loadState(dir).pendingForms.f42;
    assert.equal(savedForm.status, "submitted");
    assert.deepEqual(savedForm.values, { env: "staging", canary: true });
  } finally {
    globalThis.fetch = origFetch;
    if (origLs === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
    else process.env.ANTIGRAVITY_LS_ADDRESS = origLs;
    if (origCsrf === undefined) delete process.env.ANTIGRAVITY_CSRF_TOKEN;
    else process.env.ANTIGRAVITY_CSRF_TOKEN = origCsrf;
    if (origExe === undefined) delete process.env.ANTIGRAVITY_AGENTAPI_EXE;
    else process.env.ANTIGRAVITY_AGENTAPI_EXE = origExe;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rich media hardening: video_note circles (.mp4), photo albums (_albumMessages), animated .tgs stickers, and GPS locations", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origExe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  const promptsLog = path.join(dir, "prompts.jsonl");
  const mockExe = path.join(dir, "mock-ls");
  fs.writeFileSync(
    mockExe,
    `#!/usr/bin/env node
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(promptsLog)}, JSON.stringify(process.argv.slice(2)) + "\\n");
console.log(JSON.stringify({ response: { sendMessage: { recipientId: "11111111-2222-3333-4444-555555555555" } } }));
`,
    { mode: 0o755 }
  );
  process.env.ANTIGRAVITY_AGENTAPI_EXE = mockExe;

  globalThis.fetch = async (reqUrl) => {
    const u = String(reqUrl);
    if (u.endsWith("/getFile")) {
      return new Response(JSON.stringify({ ok: true, result: { file_path: "videonotes/circle_1.mp4" } }), { status: 200 });
    }
    if (u.includes("/file/bot")) {
      return new Response(Buffer.from("mp4-bytes"), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, result: { message_id: 999 } }), { status: 200 });
  };

  try {
    updateConfig(dir, (c) => {
      c.botToken = "7123456:AAHmocktoken123456";
      c.botInfo = { id: 7123456, username: "test_bridge_bot", first_name: "TestBot" };
      c.admins = [{ id: "555", chatId: "555", username: "alex", firstName: "Alex" }];
      c.routes = [
        {
          id: "rt_1",
          label: "DM",
          chatId: "555",
          threadId: null,
          chatType: "private",
          mode: "interactive",
          conversationId: "11111111-2222-3333-4444-555555555555",
          autoReply: true,
          liveProgress: false,
        },
      ];
      return c;
    });

    // 1. Video circle (video_note) downloads as .mp4 and marks session lastInputWasVoice = true
    await processTelegramUpdate(dir, {
      update_id: 801,
      message: {
        message_id: 201,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        video_note: { file_id: "DQACAgIAAxkBAA_circle", file_size: 4096, duration: 8 },
      },
    });
    assert.equal(loadState(dir).sessions["11111111-2222-3333-4444-555555555555"].lastInputWasVoice, true);

    // 2. Coalesced 2-photo album dispatches ONE combined prompt
    const m1 = {
      message_id: 202,
      media_group_id: "alb_1",
      chat: { id: 555, type: "private" },
      from: { id: 555, first_name: "Alex" },
      caption: "Compare these 2 screens",
      photo: [{ file_id: "ph_1", file_size: 1024 }],
    };
    const m2 = {
      message_id: 203,
      media_group_id: "alb_1",
      chat: { id: 555, type: "private" },
      from: { id: 555, first_name: "Alex" },
      photo: [{ file_id: "ph_2", file_size: 1024 }],
    };
    await processTelegramUpdate(dir, { update_id: 802, message: m1, _albumMessages: [m1, m2] });

    // 3. Animated Lottie (.tgs) sticker + GPS location never crash or feed .tgs binary to read_file
    await processTelegramUpdate(dir, {
      update_id: 804,
      message: {
        message_id: 204,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        sticker: { file_id: "stk_tgs", is_animated: true, emoji: "🔥" },
      },
    });
    await processTelegramUpdate(dir, {
      update_id: 805,
      message: {
        message_id: 205,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        location: { latitude: 52.52, longitude: 13.405 },
      },
    });

    const dispatched = fs
      .readFileSync(promptsLog, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).pop());
    assert.equal(dispatched.length, 4);
    assert.match(dispatched[0], /Telegram video circle \(video_note\)/);
    assert.match(dispatched[1], /Telegram album \(2 files\)/);
    assert.match(dispatched[2], /Telegram Animated Sticker 🔥/);
    assert.match(dispatched[3], /Telegram Location: latitude=52\.52/);
  } finally {
    globalThis.fetch = origFetch;
    if (origExe === undefined) delete process.env.ANTIGRAVITY_AGENTAPI_EXE;
    else process.env.ANTIGRAVITY_AGENTAPI_EXE = origExe;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
