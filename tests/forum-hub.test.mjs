import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { processTelegramUpdate } from "../src/core/router.mjs";
import { buildTopicLink, normalizeForumThreadId, sanitizeTopicName } from "../src/core/router/forum.mjs";
import { loadConfig, updateConfig, updateState } from "../src/core/store.mjs";

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tg-bridge-forum-test-"));
}

test("forum helpers: normalizes #General threadId=1 to null, sanitizes names, and builds t.me/c links", () => {
  assert.equal(normalizeForumThreadId({ chat: { is_forum: true }, message_thread_id: 1 }), null);
  assert.equal(
    normalizeForumThreadId({ chat: { is_forum: true }, message_thread_id: 9, is_topic_message: false }),
    null
  );
  assert.equal(
    normalizeForumThreadId({ chat: { is_forum: true }, message_thread_id: 15, is_topic_message: true }),
    15
  );
  assert.equal(buildTopicLink("-10055512345", 15), "https://t.me/c/55512345/15");
  assert.equal(buildTopicLink("-10055512345", 1), "https://t.me/c/55512345/1");
  assert.equal(buildTopicLink("-10055512345", 15, "mygroup"), "https://t.me/mygroup/15");
  assert.equal(sanitizeTopicName("  Line 1\n\tLine 2  "), "Line 1 Line 2");
  assert.equal(sanitizeTopicName("a".repeat(200)).length, 120);
});

test("forum hub: #General /chats jumps to existing topics and auto-spawns new topics named after bound chats", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origLs = process.env.ANTIGRAVITY_LS_ADDRESS;
  delete process.env.ANTIGRAVITY_LS_ADDRESS;
  const tgCalls = [];
  let nextTopicId = 40;

  globalThis.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    tgCalls.push({ method, body });
    if (method === "createForumTopic") {
      nextTopicId += 1;
      return new Response(
        JSON.stringify({ ok: true, result: { message_thread_id: nextTopicId, name: body.name } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 800 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const forumChat = { id: -10055512345, type: "supergroup", title: "Antigravity Hub", is_forum: true };

    updateConfig(dir, (c) => {
      c.botToken = "7000001:AAHforumhubtoken12345";
      c.botInfo = { id: 7000001, username: "hub_test_bot", first_name: "HubBot" };
      c.admins = [{ id: "101", chatId: "101", username: "admin" }];
      c.routes = [
        {
          id: "rt_gen",
          label: "Antigravity Hub / #General",
          chatId: "-10055512345",
          threadId: null,
          chatType: "supergroup",
          isForum: true,
          mode: "interactive",
          conversationId: null,
          autoReply: true,
        },
        {
          id: "rt_t3",
          label: "Antigravity Hub / #old-topic-name",
          chatId: "-10055512345",
          threadId: 3,
          chatType: "supergroup",
          isForum: true,
          mode: "interactive",
          conversationId: "conv-alpha-1111",
          autoReply: true,
        },
      ];
      return c;
    });

    updateState(dir, (s) => {
      s.sessions["conv-alpha-1111"] = {
        id: "conv-alpha-1111",
        title: "Trading Bot Core",
        lastActiveAt: "2027-01-02T14:00:00Z",
      };
      s.sessions["conv-beta-2222"] = {
        id: "conv-beta-2222",
        title: "Workspace CRM Refactor",
        lastActiveAt: "2027-01-02T13:00:00Z",
      };
      return s;
    });

    // 1. /chats in #General (even with threadId=1) shows 📌 direct jump URL for open topic & ➕ spawn button for unbound
    await processTelegramUpdate(dir, {
      update_id: 1,
      message: {
        message_id: 10,
        message_thread_id: 1,
        is_topic_message: false,
        chat: forumChat,
        from: { id: 101, first_name: "Admin" },
        text: "/chats",
      },
    });

    assert.equal(tgCalls.length, 1);
    assert.equal(tgCalls[0].method, "sendMessage");
    assert.equal(tgCalls[0].body.message_thread_id, undefined, "#General sendMessage must omit message_thread_id");
    const kb = tgCalls[0].body.reply_markup.inline_keyboard;
    assert.equal(kb[0][0].url, "https://t.me/c/55512345/3", "Bound chat must link directly to its open Topic #3");
    assert.equal(kb[1][0].callback_data, "sw:conv-beta-2222", "Unbound chat must have spawn callback");

    // 2. Clicking unbound chat in #General auto-creates a Forum Topic named identically to the chat!
    tgCalls.length = 0;
    const swRes = await processTelegramUpdate(dir, {
      update_id: 2,
      callback_query: {
        id: "cb_spawn_1",
        from: { id: 101, first_name: "Admin" },
        message: { message_id: 801, chat: forumChat },
        data: "sw:conv-beta-2222",
      },
    });
    assert.equal(swRes.openedTopicId, 41);
    assert.equal(swRes.reused, false);

    const createCall = tgCalls.find((c) => c.method === "createForumTopic");
    assert.ok(createCall, "Must call createForumTopic");
    assert.equal(createCall.body.name, "Workspace CRM Refactor");

    const welcomeCall = tgCalls.find((c) => c.method === "sendMessage" && c.body.message_thread_id === 41);
    assert.ok(welcomeCall, "Must send welcome header inside new Topic #41");

    const genEdit = tgCalls.find((c) => c.method === "editMessageText");
    assert.ok(genEdit, "Must update #General picker with jump link");
    assert.equal(genEdit.body.reply_markup.inline_keyboard[0][0].url, "https://t.me/c/55512345/41");

    const cfgAfter = loadConfig(dir);
    const newRoute = cfgAfter.routes.find((r) => r.threadId === 41);
    assert.equal(newRoute.conversationId, "conv-beta-2222");
    assert.equal(newRoute.label, "Antigravity Hub / #Workspace CRM Refactor");
    assert.equal(cfgAfter.routes.find((r) => r.id === "rt_gen").conversationId, null, "#General must stay unbound");

    // 3. Trying to open conv-beta again from #General reuses Topic #41 instead of duplicating!
    tgCalls.length = 0;
    const reuseRes = await processTelegramUpdate(dir, {
      update_id: 3,
      callback_query: {
        id: "cb_reuse_1",
        from: { id: 101, first_name: "Admin" },
        message: { message_id: 801, chat: forumChat },
        data: "sw:conv-beta-2222",
      },
    });
    assert.equal(reuseRes.reused, true);
    assert.equal(reuseRes.openedTopicId, 41);
    assert.equal(
      tgCalls.filter((c) => c.method === "createForumTopic").length,
      0,
      "Must NOT create duplicate topic"
    );

    // 4. /sync_topics renames old Topic #3 ("old-topic-name") to match its bound Antigravity chat ("Trading Bot Core")
    tgCalls.length = 0;
    const syncRes = await processTelegramUpdate(dir, {
      update_id: 4,
      message: {
        message_id: 12,
        chat: forumChat,
        from: { id: 101, first_name: "Admin" },
        text: "/sync_topics",
      },
    });
    assert.equal(syncRes.syncRes.renamed.length, 1);
    assert.equal(syncRes.syncRes.renamed[0].threadId, 3);
    assert.equal(syncRes.syncRes.renamed[0].to, "Trading Bot Core");
    const editTopicCall = tgCalls.find((c) => c.method === "editForumTopic");
    assert.ok(editTopicCall);
    assert.equal(editTopicCall.body.message_thread_id, 3);
    assert.equal(editTopicCall.body.name, "Trading Bot Core");
    assert.equal(
      loadConfig(dir).routes.find((r) => r.threadId === 3).label,
      "Antigravity Hub / #Trading Bot Core"
    );

    // Second sync makes 0 editForumTopic calls because both topics now match!
    tgCalls.length = 0;
    const syncRes2 = await processTelegramUpdate(dir, {
      update_id: 5,
      message: {
        message_id: 13,
        chat: forumChat,
        from: { id: 101, first_name: "Admin" },
        text: "/sync_topics",
      },
    });
    assert.equal(syncRes2.syncRes.renamed.length, 0);
    assert.equal(syncRes2.syncRes.unchanged.length, 2);
    assert.equal(tgCalls.filter((c) => c.method === "editForumTopic").length, 0);
  } finally {
    if (origLs === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
    else process.env.ANTIGRAVITY_LS_ADDRESS = origLs;
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("forum hub: sub-topics are strictly locked 1:1 and block /chats, /new, /switch, /leave, and callbacks", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origLs = process.env.ANTIGRAVITY_LS_ADDRESS;
  delete process.env.ANTIGRAVITY_LS_ADDRESS;
  const tgCalls = [];

  globalThis.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    tgCalls.push({ method, body });
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 900 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const forumChat = { id: -10055512345, type: "supergroup", title: "Antigravity Hub", is_forum: true };
    updateConfig(dir, (c) => {
      c.botToken = "7000002:AAHlocktoken123456";
      c.botInfo = { id: 7000002, username: "hub_test_bot" };
      c.admins = [{ id: "101", chatId: "101" }];
      c.routes = [
        {
          id: "rt_sub",
          label: "Antigravity Hub / #Trading Core",
          chatId: "-10055512345",
          threadId: 3,
          chatType: "supergroup",
          isForum: true,
          mode: "interactive",
          conversationId: "conv-locked-1",
          autoReply: true,
        },
      ];
      return c;
    });

    const subTopicMsg = (text, id) => ({
      update_id: id,
      message: {
        message_id: id,
        message_thread_id: 3,
        is_topic_message: true,
        chat: forumChat,
        from: { id: 101, first_name: "Admin" },
        text,
      },
    });

    for (const [idx, cmd] of ["/chats", "/new Another task", "/switch 1", "/leave"].entries()) {
      tgCalls.length = 0;
      const res = await processTelegramUpdate(dir, subTopicMsg(cmd, 10 + idx));
      assert.equal(res.topicLocked, true, `${cmd} must be locked inside sub-topic`);
      assert.match(tgCalls[0].body.text, /Topic Locked/);
      assert.equal(
        tgCalls[0].body.reply_markup.inline_keyboard[0][0].url,
        "https://t.me/c/55512345/1",
        "Lock notice must provide 1-tap jump to #General"
      );
      assert.equal(
        loadConfig(dir).routes[0].conversationId,
        "conv-locked-1",
        `${cmd} must never mutate sub-topic conversationId`
      );
    }

    // Callbacks inside sub-topic are also locked
    for (const cbData of ["act:chats", "sw:conv-other", "act:new", "act:leave"]) {
      tgCalls.length = 0;
      const res = await processTelegramUpdate(dir, {
        update_id: 50,
        callback_query: {
          id: `cb_${cbData}`,
          from: { id: 101, first_name: "Admin" },
          message: { message_id: 500, message_thread_id: 3, is_topic_message: true, chat: forumChat },
          data: cbData,
        },
      });
      assert.equal(res.topicLocked, true, `Callback ${cbData} must be locked inside sub-topic`);
      assert.equal(loadConfig(dir).routes[0].conversationId, "conv-locked-1");
    }

    // /menu inside sub-topic hides Chats / New / Leave and shows Sync Name + Open #General
    tgCalls.length = 0;
    await processTelegramUpdate(dir, subTopicMsg("/menu", 60));
    const flatButtons = tgCalls[0].body.reply_markup.inline_keyboard.flat();
    assert.ok(!flatButtons.some((b) => ["act:chats", "act:new", "act:leave"].includes(b.callback_data)));
    assert.ok(flatButtons.some((b) => b.callback_data === "act:rename_topic"));
    assert.ok(flatButtons.some((b) => b.url === "https://t.me/c/55512345/1"));

    // Disabling Forum Topic Hub via act:hub_toggle unlocks sub-topics cleanly
    tgCalls.length = 0;
    const toggleRes = await processTelegramUpdate(dir, {
      update_id: 61,
      callback_query: {
        id: "cb_toggle",
        from: { id: 101, first_name: "Admin" },
        message: { message_id: 501, chat: forumChat },
        data: "act:hub_toggle",
      },
    });
    assert.equal(toggleRes.forumTopicHub, false);
    assert.equal(loadConfig(dir).events.forumTopicHub, false);
  } finally {
    if (origLs === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
    else process.env.ANTIGRAVITY_LS_ADDRESS = origLs;
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("forum hub: direct prompt in #General auto-spawns a dedicated Topic instead of binding #General", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origExe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  const origLs = process.env.ANTIGRAVITY_LS_ADDRESS;
  delete process.env.ANTIGRAVITY_LS_ADDRESS;
  const fakeAgent = path.join(dir, "fake_agentapi");
  fs.writeFileSync(
    fakeAgent,
    `#!/usr/bin/env node
console.log(JSON.stringify({ response: { newConversation: { conversationId: "conv-spawned-77" } } }));
`,
    { mode: 0o755 }
  );
  process.env.ANTIGRAVITY_AGENTAPI_EXE = fakeAgent;
  const tgCalls = [];

  globalThis.fetch = async (url, init) => {
    const method = String(url).split("/").pop();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    tgCalls.push({ method, body });
    if (method === "createForumTopic") {
      return new Response(
        JSON.stringify({ ok: true, result: { message_thread_id: 77, name: body.name } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 950 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const forumChat = { id: -10055512345, type: "supergroup", title: "Antigravity Hub", is_forum: true };
    updateConfig(dir, (c) => {
      c.botToken = "7000003:AAHspawntoken123456";
      c.botInfo = { id: 7000003, username: "hub_test_bot" };
      c.admins = [{ id: "101", chatId: "101" }];
      c.routes = [
        {
          id: "rt_gen",
          label: "Antigravity Hub / #General",
          chatId: "-10055512345",
          threadId: null,
          chatType: "supergroup",
          isForum: true,
          mode: "interactive",
          conversationId: null,
          autoReply: true,
        },
      ];
      return c;
    });

    const res = await processTelegramUpdate(dir, {
      update_id: 70,
      message: {
        message_id: 70,
        chat: forumChat,
        from: { id: 101, first_name: "Admin" },
        text: "Audit exchange rebalance latency",
      },
    });

    assert.equal(res.spawnedTopicId, 77);
    assert.equal(res.topicName, "Audit exchange rebalance latency");

    const createCall = tgCalls.find((c) => c.method === "createForumTopic");
    assert.equal(createCall.body.name, "Audit exchange rebalance latency");

    const generalConfirm = tgCalls.find((c) => c.method === "sendMessage" && c.body.message_thread_id === undefined);
    assert.ok(generalConfirm, "#General must get a clean spawn confirmation");
    assert.equal(generalConfirm.body.reply_markup.inline_keyboard[0][0].url, "https://t.me/c/55512345/77");

    // Progress indicator (Thinking...) lands inside the new Topic #77, NOT in #General
    const topicProgress = tgCalls.find(
      (c) => c.method === "sendMessage" && c.body.message_thread_id === 77 && /Thinking/.test(c.body.text)
    );
    assert.ok(topicProgress, "Live progress message must be sent inside the newly spawned Topic #77");

    const cfgAfter = loadConfig(dir);
    assert.equal(cfgAfter.routes.find((r) => r.id === "rt_gen").conversationId, null, "#General stays clean");
    assert.ok(
      cfgAfter.routes.some(
        (r) =>
          r.threadId === 77 &&
          r.conversationId === "conv-spawned-77" &&
          r.label === "Antigravity Hub / #Audit exchange rebalance latency"
      )
    );
  } finally {
    if (origExe === undefined) delete process.env.ANTIGRAVITY_AGENTAPI_EXE;
    else process.env.ANTIGRAVITY_AGENTAPI_EXE = origExe;
    if (origLs === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
    else process.env.ANTIGRAVITY_LS_ADDRESS = origLs;
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
