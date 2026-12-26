import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import * as sdk from "../src/sdk/index.mjs";
import {
  MAX_WEBAPP_URL_LEN,
  clearRouterExtensions,
  createTelegramBridge,
  decodeUiFragment,
  getAllBotCommands,
  isBlockedMediaPath,
  loadConfig,
  loadState,
} from "../src/sdk/index.mjs";
import { updateConfig } from "../src/core/store.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tg-bridge-sdk-test-"));
}

function seedConfiguredBridge(dir) {
  updateConfig(dir, (c) => {
    c.botToken = "7123456789:AAHmockSdkSecretToken123456";
    c.botInfo = { id: 7123456789, username: "sdk_test_bot", first_name: "SdkBot" };
    c.admins = [{ id: "555", chatId: "555", username: "alex", firstName: "Alex" }];
    c.tts.geminiApiKey = "AIzaMockSdkGeminiKey9876543210";
    c.tts.provider = "gemini";
    c.routes = [
      {
        id: "rt_dm",
        label: "DM @alex",
        chatId: "555",
        threadId: null,
        chatType: "private",
        mode: "interactive",
        conversationId: "conv-sdk-1",
        autoReply: true,
        liveProgress: false,
      },
      {
        id: "rt_topic",
        label: "Ops / #deploys",
        chatId: "-100999888",
        threadId: 42,
        chatType: "supergroup",
        mode: "interactive",
        conversationId: "conv-sdk-2",
        autoReply: true,
        liveProgress: false,
      },
    ];
    return c;
  });
}

test("sdk: createTelegramBridge status/config redaction, markdown send(), ask(), createTopic(), and speak()", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const tgCalls = [];

  globalThis.fetch = async (reqUrl, init) => {
    const u = String(reqUrl);
    if (u.includes("generativelanguage.googleapis.com")) {
      // Minimal valid PCM/WAV header bytes encoded in base64 for Gemini TTS stub
      const fakeAudioB64 = Buffer.from("RIFF$\x00\x00\x00WAVEfmt ").toString("base64");
      return new Response(
        JSON.stringify({
          steps: [{ type: "model_output", content: [{ type: "audio", data: fakeAudioB64 }] }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (u.includes("api.telegram.org")) {
      const method = u.split("/").pop();
      let body = null;
      if (typeof init?.body === "string") {
        body = JSON.parse(init.body);
      } else if (init?.body instanceof FormData) {
        body = init.body;
      }
      tgCalls.push({ method, body });
      if (method === "createForumTopic") {
        return new Response(
          JSON.stringify({ ok: true, result: { message_thread_id: 777, name: body?.name || "Topic" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, result: { message_id: 100 + tgCalls.length } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch URL: ${u}`);
  };

  try {
    seedConfiguredBridge(dir);
    const bridge = createTelegramBridge({ dataDir: dir });

    // 1. Redacted config & status
    const cfg = bridge.getConfig();
    assert.equal(cfg.botToken, undefined, "Raw botToken must never be exposed by getConfig()");
    assert.equal(cfg.hasToken, true);
    assert.match(cfg.botTokenMasked, /^712345••••••/);
    assert.equal(cfg.tts.hasGeminiKey, true);
    assert.equal(cfg.tts.geminiApiKey, undefined, "Raw geminiApiKey must never be exposed by getConfig()");

    const status = bridge.getStatus();
    assert.equal(status.configured, true);
    assert.equal(status.botInfo.username, "sdk_test_bot");
    assert.equal(status.routesCount, 2);
    assert.equal(bridge.getRoutes().length, 2);

    // 2. Markdown send() with alert level & routeId
    const sent = await bridge.send({
      text: "Release **v2.5.0** with `a < b` ready",
      level: "success",
      routeId: "rt_topic",
    });
    assert.equal(sent.ok, true);
    assert.equal(sent.chatId, "-100999888");
    assert.equal(sent.threadId, 42);
    assert.equal(sent.messageIds.length, 1);
    const sendCall = tgCalls.find((c) => c.method === "sendMessage");
    assert.equal(sendCall.body.chat_id, "-100999888");
    assert.equal(sendCall.body.message_thread_id, 42);
    assert.match(sendCall.body.text, /^🟢 /);
    assert.match(sendCall.body.text, /<b>v2\.5\.0<\/b>/);
    assert.match(sendCall.body.text, /<code>a &lt; b<\/code>/);

    // 3. ask() validation & pendingAsks state persistence
    const badAsk = await bridge.ask({ question: "Proceed?", options: ["Only one"] });
    assert.equal(badAsk.ok, false);

    const askRes = await bridge.ask({
      question: "Deploy canary to EU?",
      options: ["Approve", "Hold", "Rollback"],
    });
    assert.equal(askRes.ok, true);
    assert.ok(askRes.askId);
    const savedAsk = bridge.getState().pendingAsks[askRes.askId];
    assert.equal(savedAsk.status, "pending");
    assert.deepEqual(savedAsk.options, ["Approve", "Hold", "Rollback"]);
    const askCall = tgCalls.filter((c) => c.method === "sendMessage").pop();
    const askCallbacks = askCall.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
    assert.deepEqual(askCallbacks, [
      `ask:${askRes.askId}:0`,
      `ask:${askRes.askId}:1`,
      `ask:${askRes.askId}:2`,
    ]);

    // 4. createTopic() creates forum topic and persists route in config.json
    const topicRes = await bridge.createTopic({ chatId: "-100999888", name: "SDK Alerts" });
    assert.equal(topicRes.ok, true);
    assert.equal(topicRes.threadId, 777);
    assert.equal(topicRes.route.label, "#SDK Alerts");
    assert.ok(loadConfig(dir).routes.some((r) => r.id === topicRes.route.id && r.threadId === 777));

    // 5. speak() strips Markdown, synthesizes audio, and uploads via Telegram voice/audio endpoint
    const speakRes = await bridge.speak({
      text: "## ✅ DONE\n**All 42 tests passed** in [sdk.mjs](file:///tmp/sdk.mjs#L1-L10)",
      voice: "Kore",
    });
    assert.equal(speakRes.ok, true);
    assert.equal(speakRes.engine, "gemini-3.8-flash-tts");
    assert.doesNotMatch(speakRes.spokenText, /file:\/\//);
    assert.match(speakRes.spokenText, /All 42 tests passed/);
    assert.ok(
      tgCalls.some((c) => c.method === "sendVoice" || c.method === "sendAudio"),
      "speak() must upload synthesized audio via sendVoice or sendAudio"
    );

    // 6. send({ ttsText }) synthesizes and uploads voice/audio + explicit botToken/viewerUrl overrides
    const ttsSendRes = await bridge.send({ ttsText: "Build finished cleanly", chatId: "555" });
    assert.equal(ttsSendRes.ok, true);
    assert.equal(ttsSendRes.engine, "gemini-3.8-flash-tts");

    const customBridge = createTelegramBridge({
      dataDir: dir,
      botToken: "999999999:AAHoverrideToken987654",
      viewerUrl: "https://example.test/custom-view.html",
    });
    const customUi = await customBridge.ui({
      kind: "diff",
      title: "SDK Patch",
      data: {
        patch:
          "diff --git a/src/demo.mjs b/src/demo.mjs\nindex 111..222 100644\n--- a/src/demo.mjs\n+++ b/src/demo.mjs\n@@ -1 +1,2 @@\n const a = 1;\n+const b = 2;",
      },
      chatId: "555",
    });
    assert.equal(customUi.ok, true);
    assert.ok(customUi.url.startsWith("https://example.test/custom-view.html#p="));
    const parsedPayload = decodeUiFragment(customUi.url.split("#p=")[1]);
    assert.equal(parsedPayload.data.files.length, 1);
    assert.equal(parsedPayload.data.files[0].name, "src/demo.mjs");
    assert.equal(parsedPayload.data.files[0].additions, 1);
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sdk security: bridge.send({ mediaPath }) blocks .env, ~/.ssh/id_rsa, and <dataDir>/config.json", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = async (reqUrl) => {
    fetchCalls += 1;
    const method = String(reqUrl).split("/").pop();
    return new Response(JSON.stringify({ ok: true, result: { message_id: 400 + fetchCalls, method } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    seedConfiguredBridge(dir);
    const bridge = createTelegramBridge({ dataDir: dir });

    const blockedTargets = [
      path.join(dir, ".env"),
      path.join(dir, ".env.production"),
      path.join(os.homedir(), ".ssh", "id_rsa"),
      path.join(dir, "config.json"),
    ];

    for (const targetPath of blockedTargets) {
      assert.ok(isBlockedMediaPath(targetPath, dir), `isBlockedMediaPath must block ${targetPath}`);
      const res = await bridge.send({ mediaPath: targetPath, mediaType: "document" });
      assert.equal(res.ok, false, `Expected send() to reject ${targetPath}`);
      assert.equal(res.blocked, true, `Expected blocked=true for ${targetPath}`);
      assert.ok(res.error && res.error.length > 0);
    }
    assert.equal(fetchCalls, 0, "Blocked mediaPath calls must NEVER hit network");

    // Non-sensitive file is allowed
    const safeFile = path.join(dir, "build-report.txt");
    fs.writeFileSync(safeFile, "All checks passed\n");
    const allowedRes = await bridge.send({ mediaPath: safeFile, mediaType: "document", text: "Report" });
    assert.equal(allowedRes.ok, true);
    assert.equal(fetchCalls, 1);
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sdk ui(): web_app in private DM, url in group/topic, form persistence, and standalone_html fallback", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const tgCalls = [];

  globalThis.fetch = async (reqUrl, init) => {
    const method = String(reqUrl).split("/").pop();
    if (typeof init?.body === "string") {
      tgCalls.push({ method, body: JSON.parse(init.body) });
    } else if (init?.body instanceof FormData) {
      const doc = init.body.get("document");
      const docText = doc ? await doc.text() : "";
      tgCalls.push({
        method,
        chatId: init.body.get("chat_id"),
        fileName: doc?.name || "",
        docText,
        caption: init.body.get("caption"),
      });
    }
    return new Response(JSON.stringify({ ok: true, result: { message_id: 500 + tgCalls.length } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    seedConfiguredBridge(dir);
    const bridge = createTelegramBridge({ dataDir: dir });

    // 1. Private DM -> web_app inline button with #p= compressed fragment
    const dmRes = await bridge.ui({
      kind: "table",
      title: "Latency P95",
      data: { columns: ["Service", "ms"], rows: [["api", 19]] },
      chatId: "555",
    });
    assert.equal(dmRes.ok, true);
    assert.equal(dmRes.deliveryMode, "mini_app");
    assert.ok(dmRes.url && dmRes.url.includes("#p="));
    const dmBtn = tgCalls[0].body.reply_markup.inline_keyboard[0][0];
    assert.ok(dmBtn.web_app?.url, "Private DM must use web_app button");
    assert.equal(dmBtn.url, undefined);
    const decoded = decodeUiFragment(dmBtn.web_app.url.split("#p=")[1]);
    assert.equal(decoded.title, "Latency P95");
    assert.equal(decoded.kind, "table");

    // 2. Group / Forum Topic -> url inline button (Telegram disallows web_app in groups/topics)
    const groupRes = await bridge.ui({
      kind: "chart",
      title: "Throughput",
      data: { items: [{ label: "EU", value: 85 }] },
      routeId: "rt_topic",
    });
    assert.equal(groupRes.ok, true);
    assert.equal(groupRes.deliveryMode, "mini_app");
    const groupBtn = tgCalls[1].body.reply_markup.inline_keyboard[0][0];
    assert.ok(groupBtn.url && groupBtn.url.includes("#p="), "Group/topic must use url button");
    assert.equal(groupBtn.web_app, undefined);
    assert.equal(tgCalls[1].body.message_thread_id, 42);

    // 3. Form widget registers pendingForms[formId] in state.json
    const formRes = await bridge.ui({
      kind: "form",
      title: "Release Options",
      data: { fields: [{ name: "canary", type: "boolean", default: true }] },
      chatId: "555",
    });
    assert.equal(formRes.ok, true);
    assert.ok(formRes.formId);
    assert.equal(loadState(dir).pendingForms[formRes.formId].status, "pending");

    // 4. Oversized high-entropy payload (> MAX_WEBAPP_URL_LEN) falls back to standalone_html attachment
    const hugeRows = Array.from({ length: 180 }, (_, idx) => [
      `svc-${idx}`,
      crypto.randomBytes(40).toString("hex"),
      idx === 0 ? "</script><script>alert(1)</script>" : "ok",
    ]);
    const bigRes = await bridge.ui({
      kind: "table",
      title: "Massive Audit Export",
      data: { columns: ["Service", "Hash", "Note"], rows: hugeRows },
      chatId: "555",
    });
    assert.equal(bigRes.ok, true);
    assert.equal(bigRes.deliveryMode, "standalone_html");
    assert.equal(bigRes.url, null);
    const docCall = tgCalls.find((c) => c.method === "sendDocument");
    assert.ok(docCall, "Oversized UI payload must fall back to sendDocument");
    assert.match(docCall.fileName, /^table_\d+\.html$/);
    assert.ok(
      docCall.docText.includes("window.__INLINE_UI_PAYLOAD__ = "),
      "Standalone HTML must inject window.__INLINE_UI_PAYLOAD__"
    );
    assert.ok(
      !docCall.docText.includes("/* __INLINE_PAYLOAD_SLOT__ */"),
      "Template placeholder must be replaced"
    );
    assert.ok(
      docCall.docText.includes("<\\/script>"),
      "Embedded </script> inside JSON payload must be escaped"
    );
    assert.ok(MAX_WEBAPP_URL_LEN === 7500);
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sdk extensions: registerCommand() & use() run for authorized admins at 0 tokens, ignore unauthorized, and unsubscribe cleanly", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const tgCalls = [];

  globalThis.fetch = async (reqUrl, init) => {
    const method = String(reqUrl).split("/").pop();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    tgCalls.push({ method, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 700 + tgCalls.length } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    clearRouterExtensions();
    seedConfiguredBridge(dir);
    const bridge = createTelegramBridge({ dataDir: dir });

    const cmdCalls = [];
    const mwCalls = [];

    const unsubCmd = bridge.registerCommand(
      "deploy_check",
      async (ctx) => {
        cmdCalls.push({ command: ctx.command, args: ctx.args, chatId: ctx.chatId });
        await ctx.reply(`✅ Deploy check passed for <b>${ctx.args || "default"}</b>`);
      },
      { description: "Run zero-token deployment health check" }
    );

    const unsubMw = bridge.use(async (ctx) => {
      mwCalls.push({ chatId: ctx.chatId, text: ctx.msg?.text });
      // Pass through to command handler
    });

    assert.ok(
      getAllBotCommands().some((c) => c.command === "deploy_check"),
      "getAllBotCommands() must include registered custom command"
    );

    // 1. Unauthorized sender -> MUST be ignored before middleware and custom command
    const unauthRes = await bridge.processUpdate({
      update_id: 9001,
      message: {
        message_id: 10,
        chat: { id: 999999, type: "private" },
        from: { id: 999999, first_name: "Intruder" },
        text: "/deploy_check prod",
      },
    });
    assert.equal(unauthRes.handled, false);
    assert.equal(unauthRes.ignored, "unauthorized");
    assert.equal(mwCalls.length, 0, "Middleware must NOT run for unauthorized senders");
    assert.equal(cmdCalls.length, 0, "Custom command must NOT run for unauthorized senders");

    // 2. Authorized admin -> middleware runs, then custom command executes at 0 LLM tokens
    const authRes = await bridge.processUpdate({
      update_id: 9002,
      message: {
        message_id: 11,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        text: "/deploy_check staging",
      },
    });
    assert.equal(authRes.handled, true);
    assert.equal(authRes.customCommand, "deploy_check");
    assert.equal(mwCalls.length, 1);
    assert.deepEqual(cmdCalls, [{ command: "deploy_check", args: "staging", chatId: "555" }]);
    assert.equal(tgCalls.length, 1);
    assert.match(tgCalls[0].body.text, /Deploy check passed for <b>staging<\/b>/);
    assert.equal(loadState(dir).stats.localCommandsHandled, 1);

    // 3. Middleware short-circuit interception
    const unsubBlock = bridge.use(async (ctx) => {
      if (ctx.msg?.text === "/intercept_me") {
        return { handled: true, intercepted: true };
      }
    });
    const interceptedRes = await bridge.processUpdate({
      update_id: 9003,
      message: {
        message_id: 12,
        chat: { id: 555, type: "private" },
        from: { id: 555, first_name: "Alex" },
        text: "/intercept_me",
      },
    });
    assert.equal(interceptedRes.handled, true);
    assert.equal(interceptedRes.via, "middleware");
    assert.equal(interceptedRes.intercepted, true);

    // 4. Unsubscribe + clearRouterExtensions() cleanup
    unsubCmd();
    unsubMw();
    assert.ok(
      !getAllBotCommands().some((c) => c.command === "deploy_check"),
      "Unsubscribed command must be removed from getAllBotCommands()"
    );
    unsubBlock();
    clearRouterExtensions();
  } finally {
    clearRouterExtensions();
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sdk types & package exports: index.d.ts declares every export of src/sdk/index.mjs and package.json paths exist", () => {
  const dtsPath = path.join(ROOT, "src", "sdk", "index.d.ts");
  assert.ok(fs.existsSync(dtsPath), "src/sdk/index.d.ts must exist");
  const dtsContent = fs.readFileSync(dtsPath, "utf8");

  const exportedNames = Object.keys(sdk).sort();
  assert.ok(exportedNames.length >= 25, `Expected comprehensive SDK exports, got ${exportedNames.length}`);
  for (const symbol of exportedNames) {
    const declRe = new RegExp(`export\\s+(?:declare\\s+)?(?:function|const|class|type|interface)\\s+${symbol}\\b`);
    assert.match(
      dtsContent,
      declRe,
      `Exported SDK symbol "${symbol}" must be declared in src/sdk/index.d.ts`
    );
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.types, "./src/sdk/index.d.ts");
  assert.equal(pkg.exports["."].import, "./src/sdk/index.mjs");
  assert.equal(pkg.exports["."].types, "./src/sdk/index.d.ts");
  assert.equal(pkg.exports["./sdk"].import, "./src/sdk/index.mjs");
  assert.equal(pkg.exports["./sdk"].types, "./src/sdk/index.d.ts");

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const pathsToCheck = typeof target === "string" ? [target] : Object.values(target);
    for (const relPath of pathsToCheck) {
      const fullPath = path.resolve(ROOT, relPath);
      assert.ok(fs.existsSync(fullPath), `package.json export "${subpath}" -> "${relPath}" must exist`);
    }
  }
});
