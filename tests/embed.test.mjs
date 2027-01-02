import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import {
  MAX_EMBED_HTML_BYTES,
  buildEmbedViewerPayload,
  extractAgentEmbeds,
  extractHtmlReadableText,
  extractHtmlTitle,
  extractLocalImageRefs,
  findHeadlessBrowser,
  renderHtmlToPng,
  resolveSafeEmbedHtml,
  resolveSafeLocalImage,
  wrapAntigravityHtml,
} from "../src/core/embed.mjs";
import { sendMedia } from "../src/core/telegram-api.mjs";
import {
  MAX_WEBAPP_URL_LEN,
  buildViewerUrl,
  decodeUiFragment,
  renderWidgetTelegramPreview,
} from "../src/core/smart-ui.mjs";
import { loadState, updateConfig, updateState } from "../src/core/store.mjs";
import { handleStop } from "../src/hook-runner.mjs";
import { createTelegramBridge } from "../src/sdk/index.mjs";

const SAMPLE_CARD_HTML = `<!DOCTYPE html>
<html>
<head>
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
</head>
<body class="bg-transparent text-[var(--foreground)] antialiased p-0 m-0">
  <div class="my-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="text-sm font-semibold text-[var(--foreground)]">
        Portfolio Status &#8594; #1024 ETH/USDT SHORT ($3120.50 &#8594; $3128.10 &middot; -4.15% ROE)
      </div>
      <span
        class="rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
        style="background: color-mix(in srgb, var(--error) 16%, transparent); color: var(--error);"
      >
        Drawdown Up
      </span>
    </div>
    <div class="mt-2.5 pt-2.5 border-t border-[var(--card-border)] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs tabular-nums">
      <div class="space-y-0.5">
        <div class="text-[var(--muted-foreground)] font-medium">Primary Venues &middot; A + B</div>
        <div class="text-[var(--foreground)]">Closed: <span class="font-semibold">-$120.40 USDT</span></div>
        <div class="text-[var(--foreground)]">Current: <span class="font-semibold">-$121.05 USDT</span></div>
      </div>
      <div class="space-y-0.5">
        <div class="text-[var(--muted-foreground)] font-medium">Secondary &middot; C</div>
        <div class="text-[var(--foreground)]">Closed: <span class="font-semibold">+$18.20 USDT</span></div>
        <div class="text-[var(--foreground)]">Current: <span class="font-semibold">+$17.95 USDT</span></div>
      </div>
    </div>
  </div>
</body>
</html>`;

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tg-bridge-embed-test-"));
}

test("embed extraction: parses <agent-embed> tags while ignoring fenced and inline code", () => {
  const md = [
    "Here is the live update:",
    "",
    '<agent-embed src="file:///tmp/status_card.html"></agent-embed>',
    "",
    "Example syntax in inline code: `<agent-embed src=\"file:///tmp/ignored_inline.html\"></agent-embed>`",
    "",
    "```html",
    '<agent-embed src="file:///tmp/ignored_fence.html"></agent-embed>',
    "```",
    "",
    '<agent-embed src="file:///tmp/second_card.htm" />',
    '<agent-embed file="/tmp/third_card.html" />',
  ].join("\n");

  const { cleanMarkdown, embeds } = extractAgentEmbeds(md);
  assert.equal(embeds.length, 3);
  assert.equal(embeds[0].filePath, "/tmp/status_card.html");
  assert.equal(embeds[1].filePath, "/tmp/second_card.htm");
  assert.equal(embeds[2].filePath, "/tmp/third_card.html");
  assert.ok(!cleanMarkdown.includes("status_card.html"));
  assert.ok(!cleanMarkdown.includes("second_card.htm"));
  assert.ok(!cleanMarkdown.includes("third_card.html"));
  assert.ok(cleanMarkdown.includes("ignored_inline.html"), "Inline code example must stay intact");
  assert.ok(cleanMarkdown.includes("ignored_fence.html"), "Fenced code example must stay intact");
});

test("embed security: blocks sensitive paths, non-HTML files, remote schemes, and oversized artifacts", () => {
  const dir = makeTmpDir();
  try {
    const htmlFile = path.join(dir, "card.html");
    const jsonFile = path.join(dir, "config.json");
    const envFile = path.join(dir, ".env");
    const hugeFile = path.join(dir, "huge.html");

    fs.writeFileSync(htmlFile, SAMPLE_CARD_HTML, "utf8");
    fs.writeFileSync(jsonFile, '{"botToken":"secret"}', "utf8");
    fs.writeFileSync(envFile, "SECRET=1\n", "utf8");
    fs.writeFileSync(hugeFile, "<div>" + "a".repeat(MAX_EMBED_HTML_BYTES + 100) + "</div>", "utf8");

    const ok = resolveSafeEmbedHtml(pathToFileURL(htmlFile).href, dir);
    assert.equal(ok.ok, true);
    assert.equal(ok.fileName, "card.html");
    assert.match(ok.title, /Portfolio Status → #1024 ETH\/USDT SHORT/);
    assert.match(ok.readableText, /Drawdown Up/);
    assert.match(ok.readableText, /-\$120\.40 USDT/);

    assert.equal(resolveSafeEmbedHtml(jsonFile, dir).blocked, true);
    assert.equal(resolveSafeEmbedHtml(envFile, dir).blocked, true);
    assert.equal(resolveSafeEmbedHtml(path.join(os.homedir(), ".ssh", "id_rsa"), dir).blocked, true);
    assert.equal(resolveSafeEmbedHtml("https://example.com/card.html", dir).ok, false);
    assert.equal(resolveSafeEmbedHtml(hugeFile, dir).ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("embed wrapping, readable text extraction, and Mini App #p= roundtrip", () => {
  const text = extractHtmlReadableText(SAMPLE_CARD_HTML);
  assert.match(text, /Portfolio Status → #1024 ETH\/USDT SHORT/);
  assert.match(text, /Drawdown Up/);
  assert.ok(!text.includes("<div"));
  assert.ok(!text.includes("tailwindcss"));

  const title = extractHtmlTitle(SAMPLE_CARD_HTML, "fallback.html");
  assert.match(title, /^Portfolio Status → #1024/);

  const wrappedDark = wrapAntigravityHtml(SAMPLE_CARD_HTML, {
    theme: "dark",
    inlineTailwindJs: "window.__tw = '</script>';",
  });
  assert.ok(wrappedDark.includes("--card-border:"));
  assert.ok(wrappedDark.includes("--error:"));
  assert.ok(wrappedDark.includes('<html class="dark"'));
  assert.ok(wrappedDark.includes("<\\/script>"), "Must safely escape </script> in inlined Tailwind JS");
  assert.ok(!wrappedDark.includes("gstatic.com/antigravity/web/dev/tailwindcss.min.js"));

  const payload = buildEmbedViewerPayload({
    html: SAMPLE_CARD_HTML,
    fileName: "status_card.html",
    botUsername: "demo_bot",
    theme: "dark",
  });
  const url = buildViewerUrl(payload);
  assert.ok(url.length < MAX_WEBAPP_URL_LEN, `Card Mini App URL (${url.length}) should fit budget`);
  const decoded = decodeUiFragment(url.split("#p=")[1]);
  assert.equal(decoded.kind, "html");
  assert.equal(decoded.data.fileName, "status_card.html");

  const preview = renderWidgetTelegramPreview(payload);
  assert.match(preview, /🖼 <b>Portfolio Status/);
  assert.match(preview, /Drawdown Up/);
});

test("embed PNG renderer: renders real Retina PNG when local Chromium is installed", async (t) => {
  const browser = findHeadlessBrowser();
  if (!browser) {
    t.skip("No local Chromium/Chrome browser installed on this runner");
    return;
  }

  const dir = makeTmpDir();
  try {
    const rendered = await renderHtmlToPng(SAMPLE_CARD_HTML, {
      theme: "dark",
      width: 680,
      deviceScaleFactor: 2,
      dataDir: dir,
      allowTailwindFetch: false, // stay 100% offline in unit tests
    });
    assert.equal(rendered.ok, true, `Expected PNG render success, got: ${rendered.error}`);
    assert.ok(rendered.path && fs.existsSync(rendered.path));

    const buf = fs.readFileSync(rendered.path);
    // PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
    assert.deepEqual(
      [...buf.subarray(0, 8)],
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      "Output must be a valid PNG image"
    );
    // Read PNG IHDR width & height (big-endian uint32 at bytes 16..24)
    const pngW = buf.readUInt32BE(16);
    const pngH = buf.readUInt32BE(20);
    assert.ok(pngW >= 1200, `Expected 2x Retina width >= 1200px, got ${pngW}`);
    assert.ok(pngH >= 120, `Expected non-empty card height >= 120px, got ${pngH}`);
    fs.rmSync(rendered.path, { force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Stop hook: auto-delivers <agent-embed> across photo_miniapp, miniapp, off, and standalone HTML fallback", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origBrowserEnv = process.env.TELEGRAM_BRIDGE_BROWSER_PATH;
  const tgCalls = [];

  globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    if (urlStr.startsWith("http://127.0.0.1:")) {
      return origFetch(url, init);
    }
    if (!urlStr.includes("api.telegram.org")) {
      return new Response("", { status: 404 });
    }
    const method = urlStr.split("/").pop();
    let parsedBody = null;
    let formKeys = null;
    if (init?.body instanceof FormData) {
      formKeys = {};
      for (const [k, v] of init.body.entries()) {
        formKeys[k] = typeof v === "string" ? v : { name: v.name, size: v.size, type: v.type };
      }
    } else if (typeof init?.body === "string") {
      parsedBody = JSON.parse(init.body);
    }
    tgCalls.push({ method, body: parsedBody, form: formKeys });
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 500 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const cardPath = path.join(dir, "status_card.html");
    fs.writeFileSync(cardPath, SAMPLE_CARD_HTML, "utf8");
    const cardUri = pathToFileURL(cardPath).href;

    const transcriptPath = path.join(dir, "transcript.jsonl");
    const writeTurn = (stepIndex, content) => {
      fs.writeFileSync(
        transcriptPath,
        [
          JSON.stringify({ step_index: stepIndex - 1, type: "USER_INPUT", content: "status?" }),
          JSON.stringify({ step_index: stepIndex, type: "PLANNER_RESPONSE", content }),
        ].join("\n") + "\n",
        "utf8"
      );
    };

    updateConfig(dir, (c) => {
      c.botToken = "7999999:AAHmockembedtoken12345";
      c.botInfo = { id: 7999999, username: "embed_test_bot", first_name: "EmbedBot" };
      c.admins = [{ id: "1001", chatId: "1001", username: "tester" }];
      c.routes = [
        {
          id: "r_embed",
          label: "Private DM",
          chatId: "1001",
          threadId: null,
          mode: "interactive",
          conversationId: "conv-embed-1",
          autoReply: true,
        },
      ];
      return c;
    });

    // 1. Mode: miniapp (no browser needed -> readable preview + web_app Mini App button, raw tag stripped)
    updateConfig(dir, (c) => {
      c.events.agentEmbedMode = "miniapp";
      return c;
    });
    writeTurn(2, `Updated position:\n\n<agent-embed src="${cardUri}"></agent-embed>`);
    await handleStop(dir, {
      conversationId: "conv-embed-1",
      transcriptPath,
      terminationReason: "COMPLETED",
    });

    assert.equal(tgCalls.length, 2, "Expected clean text message + interactive HTML preview message");
    assert.equal(tgCalls[0].method, "sendMessage");
    assert.ok(!tgCalls[0].body.text.includes("agent-embed"), "Raw <agent-embed> tag must never leak");
    assert.ok(!tgCalls[0].body.text.includes("file://"), "Local file path must never leak");
    assert.equal(tgCalls[1].method, "sendMessage");
    assert.match(tgCalls[1].body.text, /Portfolio Status/);
    assert.ok(
      tgCalls[1].body.reply_markup.inline_keyboard[0][0].web_app?.url.includes("#p="),
      "Private DM must attach a web_app Mini App button"
    );

    // 2. Mode: off -> raw tag stripped, readable text delivered instead of broken path
    tgCalls.length = 0;
    updateConfig(dir, (c) => {
      c.events.agentEmbedMode = "off";
      return c;
    });
    writeTurn(4, `<agent-embed src="${cardUri}"></agent-embed>`);
    await handleStop(dir, {
      conversationId: "conv-embed-1",
      transcriptPath,
      terminationReason: "COMPLETED",
    });
    assert.equal(tgCalls.length, 1);
    assert.equal(tgCalls[0].method, "sendMessage");
    assert.match(tgCalls[0].body.text, /Drawdown Up/);
    assert.ok(!tgCalls[0].body.text.includes("agent-embed"));

    // 3. Oversized HTML card -> standalone_html offline .html document fallback
    tgCalls.length = 0;
    const hugeCards = Array.from({ length: 1200 }, (_, i) => `<div>Item-${i}-${(i * 7919) % 99991}</div>`).join("");
    const bigCardPath = path.join(dir, "big_card.html");
    fs.writeFileSync(bigCardPath, `<!DOCTYPE html><html><body>${hugeCards}</body></html>`, "utf8");
    updateConfig(dir, (c) => {
      c.events.agentEmbedMode = "miniapp";
      return c;
    });
    writeTurn(6, `<agent-embed src="${pathToFileURL(bigCardPath).href}"></agent-embed>`);
    await handleStop(dir, {
      conversationId: "conv-embed-1",
      transcriptPath,
      terminationReason: "COMPLETED",
    });
    assert.equal(tgCalls.length, 1);
    assert.equal(tgCalls[0].method, "sendDocument");
    assert.equal(tgCalls[0].form.document.name, "big_card.html");

    // 4. Mode: photo_miniapp with real local browser (if installed) -> single combined sendPhoto + web_app button
    if (findHeadlessBrowser()) {
      tgCalls.length = 0;
      updateConfig(dir, (c) => {
        c.events.agentEmbedMode = "photo_miniapp";
        return c;
      });
      // Simulate an active progress pill that should be deleted cleanly before photo send
      updateState(dir, (s) => {
        s.sessions["conv-embed-1"] = {
          ...(s.sessions["conv-embed-1"] || {}),
          progressMessageId: 42,
          progressChatId: "1001",
        };
        return s;
      });
      writeTurn(8, `Live card:\n<agent-embed src="${cardUri}"></agent-embed>`);
      await handleStop(dir, {
        conversationId: "conv-embed-1",
        transcriptPath,
        terminationReason: "COMPLETED",
      });
      assert.equal(tgCalls[0].method, "deleteMessage");
      assert.equal(tgCalls[1].method, "sendPhoto");
      assert.match(tgCalls[1].form.caption, /Live card:/);
      const markup = JSON.parse(tgCalls[1].form.reply_markup);
      assert.ok(markup.inline_keyboard[0][0].web_app?.url.includes("#p="));
      assert.ok(loadState(dir).messageMap[`1001:${500 + 2}`], "Photo message ID must be tracked for Reply-to-Route");
    }
  } finally {
    if (origBrowserEnv === undefined) delete process.env.TELEGRAM_BRIDGE_BROWSER_PATH;
    else process.env.TELEGRAM_BRIDGE_BROWSER_PATH = origBrowserEnv;
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("SDK bridge.ui(kind='html'): supports htmlPath, security blocking, and standalone fallback", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const tgCalls = [];

  globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    if (urlStr.startsWith("http://127.0.0.1:")) {
      return origFetch(url, init);
    }
    if (!urlStr.includes("api.telegram.org")) {
      return new Response("", { status: 404 });
    }
    const method = urlStr.split("/").pop();
    let body = null;
    if (typeof init?.body === "string") body = JSON.parse(init.body);
    tgCalls.push({ method, body });
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 700 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const cardPath = path.join(dir, "sdk_card.html");
    fs.writeFileSync(cardPath, SAMPLE_CARD_HTML, "utf8");

    updateConfig(dir, (c) => {
      c.botToken = "7111111:AAHsdktoken123456";
      c.botInfo = { id: 7111111, username: "sdk_bot" };
      c.admins = [{ id: "2002", chatId: "2002" }];
      return c;
    });

    const bridge = createTelegramBridge({ dataDir: dir });

    // 1. Security block on sensitive non-HTML path
    const blocked = await bridge.ui({
      kind: "html",
      htmlPath: path.join(os.homedir(), ".ssh", "id_rsa"),
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.blocked, true);
    assert.equal(tgCalls.length, 0);

    // 2. Valid htmlPath delivery in Mini App mode
    const res = await bridge.ui({
      kind: "html",
      htmlPath: cardPath,
      renderPhoto: false,
    });
    assert.equal(res.ok, true);
    assert.equal(res.deliveryMode, "mini_app");
    assert.ok(res.url?.includes("#p="));
    assert.equal(tgCalls.length, 1);
    assert.match(tgCalls[0].body.text, /Portfolio Status/);
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("local screenshots: extracts file:// and markdown images, blocks sensitive paths, and auto-sends via Stop hook", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const tgCalls = [];

  globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    if (!urlStr.includes("api.telegram.org")) return new Response("", { status: 404 });
    const method = urlStr.split("/").pop();
    let body = null;
    let form = null;
    if (init?.body instanceof FormData) {
      form = {};
      for (const [k, v] of init.body.entries()) {
        form[k] = typeof v === "string" ? v : { name: v.name, size: v.size, type: v.type };
      }
    } else if (typeof init?.body === "string") {
      body = JSON.parse(init.body);
    }
    tgCalls.push({ method, body, form });
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 900 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    // 1x1 valid PNG bytes
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
      "base64"
    );
    const shot1 = path.join(dir, "proof_dashboard.png");
    const shot2 = path.join(dir, "proof_project.png");
    fs.writeFileSync(shot1, pngBytes);
    fs.writeFileSync(shot2, pngBytes);

    const md = [
      "Verified live:",
      `- [proof_dashboard.png](${pathToFileURL(shot1).href})`,
      `- ![Project view](${shot2})`,
      `- [dup.png](${pathToFileURL(shot1).href})`,
      `- [remote.png](https://example.com/remote.png)`,
      "- `![ignored](/tmp/code_span.png)`",
      "```md",
      "![ignored_fence](/tmp/fence.png)",
      "```",
    ].join("\n");

    const refs = extractLocalImageRefs(md);
    assert.equal(refs.length, 2, "Must deduplicate and skip remote URLs and code spans");
    assert.equal(refs[0].filePath, shot1);
    assert.equal(refs[1].filePath, shot2);
    assert.equal(resolveSafeLocalImage(shot1, dir).ok, true);
    assert.equal(resolveSafeLocalImage(path.join(dir, "config.json"), dir).blocked, true);

    updateConfig(dir, (c) => {
      c.botToken = "7222222:AAHshottoken123456";
      c.botInfo = { id: 7222222, username: "shot_bot" };
      c.admins = [{ id: "3003", chatId: "3003" }];
      c.routes = [
        {
          id: "r_shot",
          label: "DM",
          chatId: "3003",
          threadId: null,
          mode: "interactive",
          conversationId: "conv-shot-1",
          autoReply: true,
        },
      ];
      return c;
    });

    const transcriptPath = path.join(dir, "transcript.jsonl");
    const writeTurn = (step, content) => {
      fs.writeFileSync(
        transcriptPath,
        [
          JSON.stringify({ type: "USER_INPUT", step_index: step - 1, content: "check" }),
          JSON.stringify({ type: "PLANNER_RESPONSE", step_index: step, content }),
        ].join("\n") + "\n"
      );
    };

    // Single screenshot + short reply -> combined into 1 photo message
    writeTurn(2, `Deployed cleanly: [proof_dashboard.png](${pathToFileURL(shot1).href})`);
    await handleStop(dir, {
      conversationId: "conv-shot-1",
      transcriptPath,
      terminationReason: "COMPLETED",
    });
    assert.equal(tgCalls.length, 1);
    assert.equal(tgCalls[0].method, "sendPhoto");
    assert.equal(tgCalls[0].form.photo.name, "proof_dashboard.png");
    assert.match(tgCalls[0].form.caption, /Deployed cleanly/);

    // Multiple screenshots -> text message + 2 photo messages
    tgCalls.length = 0;
    writeTurn(
      4,
      `Both screenshots ready:\n- [proof_dashboard.png](${pathToFileURL(shot1).href})\n- ![Project view](${shot2})`
    );
    await handleStop(dir, {
      conversationId: "conv-shot-1",
      transcriptPath,
      terminationReason: "COMPLETED",
    });
    assert.equal(tgCalls.length, 3);
    assert.equal(tgCalls[0].method, "sendMessage");
    assert.equal(tgCalls[1].method, "sendPhoto");
    assert.equal(tgCalls[1].form.photo.name, "proof_dashboard.png");
    assert.equal(tgCalls[2].method, "sendPhoto");
    assert.equal(tgCalls[2].form.photo.name, "proof_project.png");
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("sendMedia: retries on entity parse error, missing reply target, and falls back to sendDocument on invalid photo dimensions", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const attempts = [];

  globalThis.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    const form = {};
    if (init?.body instanceof FormData) {
      for (const [k, v] of init.body.entries()) {
        form[k] = typeof v === "string" ? v : v.name;
      }
    }
    attempts.push({ method, form });
    if (attempts.length === 1) {
      return new Response(
        JSON.stringify({ ok: false, description: "Bad Request: message to be replied not found" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    if (attempts.length === 2) {
      return new Response(
        JSON.stringify({ ok: false, description: "Bad Request: can't parse entities: Unclosed tag" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    if (attempts.length === 3 && method === "sendPhoto") {
      return new Response(
        JSON.stringify({ ok: false, description: "Bad Request: PHOTO_INVALID_DIMENSIONS" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 999 } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const imgPath = path.join(dir, "tall_card.png");
    fs.writeFileSync(imgPath, Buffer.from("89504e470d0a1a0a", "hex"));

    const res = await sendMedia("7333333:AAHtesttoken", "photo", {
      chatId: "4004",
      filePath: imgPath,
      caption: "<b>Broken HTML",
      replyToMessageId: 12345,
    });
    assert.equal(res.ok, true);
    assert.equal(attempts.length, 4);
    assert.equal(attempts[0].method, "sendPhoto");
    assert.equal(attempts[0].form.reply_to_message_id, "12345");
    assert.equal(attempts[1].form.reply_to_message_id, undefined, "Dropped missing reply_to_message_id");
    assert.equal(attempts[2].form.parse_mode, undefined, "Stripped parse_mode after entity error");
    assert.equal(attempts[2].form.caption, "Broken HTML");
    assert.equal(attempts[3].method, "sendDocument", "Fell back to sendDocument on PHOTO_INVALID_DIMENSIONS");
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
