import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { processTelegramUpdate } from "../src/core/router.mjs";
import { getMergedProjects } from "../src/core/router/menus.mjs";
import { loadConfig, updateConfig, updateState } from "../src/core/store.mjs";

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tg-bridge-proj-test-"));
}

test("projects picker: discovers projects from sessions, filters /chats, and creates new topics inside chosen projectId", async () => {
  const dir = makeTmpDir();
  const origFetch = globalThis.fetch;
  const origLs = process.env.ANTIGRAVITY_LS_ADDRESS;
  const origCsrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  const origExe = process.env.ANTIGRAVITY_AGENTAPI_EXE;

  const tgCalls = [];
  const csCalls = [];

  process.env.ANTIGRAVITY_LS_ADDRESS = "127.0.0.1:49999";
  process.env.ANTIGRAVITY_CSRF_TOKEN = "mock-csrf";
  delete process.env.ANTIGRAVITY_AGENTAPI_EXE;

  globalThis.fetch = async (url, init) => {
    const urlStr = String(url);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;

    if (urlStr.includes("/product.v1.ConversationService/")) {
      const method = urlStr.split("/").pop();
      csCalls.push({ method, body });
      if (method === "ListConversations") {
        return new Response(
          JSON.stringify({
            conversations: [
              {
                id: "conv-a1",
                annotations: { title: "Order Router Fix" },
                metadata: { projectId: "proj-alpha-1111" },
                state: { runState: "RUN_STATE_IDLE", updateTime: "2027-01-02T15:00:00Z" },
              },
              {
                id: "conv-a2",
                annotations: { title: "Risk Guard Tuning" },
                metadata: { projectId: "proj-alpha-1111" },
                state: { runState: "RUN_STATE_IDLE", updateTime: "2027-01-02T14:30:00Z" },
              },
              {
                id: "conv-b1",
                annotations: { title: "Dashboard Layout" },
                metadata: { projectId: "proj-beta-2222" },
                state: { runState: "RUN_STATE_IDLE", updateTime: "2027-01-02T13:00:00Z" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (method === "CreateConversation") {
        return new Response(
          JSON.stringify({ conversation: { id: "conv-created-in-proj-a" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
    }

    const method = urlStr.split("/").pop();
    tgCalls.push({ method, body });
    if (method === "createForumTopic") {
      return new Response(
        JSON.stringify({ ok: true, result: { message_thread_id: 91, name: body.name } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 1100 + tgCalls.length } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const forumChat = { id: -10055599999, type: "supergroup", title: "Workspace Hub", is_forum: true };

    updateConfig(dir, (c) => {
      c.botToken = "7000010:AAHprojecttoken12345";
      c.botInfo = { id: 7000010, username: "proj_bot" };
      c.admins = [{ id: "303", chatId: "303" }];
      c.routes = [
        {
          id: "rt_gen",
          label: "Workspace Hub / #General",
          chatId: "-10055599999",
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

    updateState(dir, (s) => {
      s.sessions["conv-a1"] = { id: "conv-a1", cwd: "/work/alpha-engine", lastActiveAt: "2027-01-02T15:00:00Z" };
      s.sessions["conv-b1"] = { id: "conv-b1", cwd: "/work/beta-portal", lastActiveAt: "2027-01-02T13:00:00Z" };
      return s;
    });

    // 1. Project discovery joins projectId with folder basename
    const projects = await getMergedProjects(dir);
    assert.equal(projects.length, 2);
    assert.equal(projects[0].id, "proj-alpha-1111");
    assert.equal(projects[0].name, "alpha-engine");
    assert.equal(projects[0].chatCount, 2);
    assert.equal(projects[1].name, "beta-portal");

    // 2. /projects in #General renders project picker
    await processTelegramUpdate(dir, {
      update_id: 1,
      message: {
        message_id: 1,
        chat: forumChat,
        from: { id: 303, first_name: "Dev" },
        text: "/projects",
      },
    });
    assert.equal(tgCalls[0].method, "sendMessage");
    assert.match(tgCalls[0].body.text, /alpha-engine/);
    assert.match(tgCalls[0].body.text, /beta-portal/);
    assert.equal(tgCalls[0].body.reply_markup.inline_keyboard[0][0].callback_data, "pj:proj-alpha-1111");

    // 3. Selecting pj:proj-alpha-1111 pins projectId & projectName on #General route
    tgCalls.length = 0;
    const pickRes = await processTelegramUpdate(dir, {
      update_id: 2,
      callback_query: {
        id: "cb_pj_1",
        from: { id: 303, first_name: "Dev" },
        message: { message_id: 1101, chat: forumChat },
        data: "pj:proj-alpha-1111",
      },
    });
    assert.equal(pickRes.projectId, "proj-alpha-1111");
    assert.equal(pickRes.projectName, "alpha-engine");
    assert.equal(loadConfig(dir).routes[0].projectId, "proj-alpha-1111");
    assert.equal(loadConfig(dir).routes[0].projectName, "alpha-engine");

    // 4. Filtering /chats by project (chpj:...) shows ONLY alpha-engine chats
    tgCalls.length = 0;
    await processTelegramUpdate(dir, {
      update_id: 3,
      callback_query: {
        id: "cb_chpj_1",
        from: { id: 303, first_name: "Dev" },
        message: { message_id: 1101, chat: forumChat },
        data: "chpj:proj-alpha-1111:0",
      },
    });
    const filteredEdit = tgCalls.find((c) => c.method === "editMessageText");
    assert.match(filteredEdit.body.text, /Order Router Fix/);
    assert.match(filteredEdit.body.text, /Risk Guard Tuning/);
    assert.ok(!filteredEdit.body.text.includes("Dashboard Layout"), "Other project's chat must be filtered out");

    // 5. Sending a new prompt in #General creates a new Topic AND passes exact projectId to CreateConversation!
    tgCalls.length = 0;
    csCalls.length = 0;
    const spawnRes = await processTelegramUpdate(dir, {
      update_id: 4,
      message: {
        message_id: 4,
        chat: forumChat,
        from: { id: 303, first_name: "Dev" },
        text: "Add slippage alert rule",
      },
    });
    assert.equal(spawnRes.spawnedTopicId, 91);
    const createConv = csCalls.find((c) => c.method === "CreateConversation");
    assert.ok(createConv, "Must call ConversationService/CreateConversation when projectId is explicitly selected");
    assert.equal(createConv.body.projectId, "proj-alpha-1111");
    assert.equal(createConv.body.title, "Add slippage alert rule");

    const genMsg = tgCalls.find((c) => c.method === "sendMessage" && c.body.message_thread_id === undefined);
    assert.match(genMsg.body.text, /alpha-engine/);

    const newTopicRoute = loadConfig(dir).routes.find((r) => r.threadId === 91);
    assert.equal(newTopicRoute.projectId, "proj-alpha-1111");
    assert.equal(newTopicRoute.conversationId, "conv-created-in-proj-a");

    // 6. Resetting project to Auto clears projectId
    const resetRes = await processTelegramUpdate(dir, {
      update_id: 5,
      callback_query: {
        id: "cb_pj_auto",
        from: { id: 303, first_name: "Dev" },
        message: { message_id: 1101, chat: forumChat },
        data: "pj:auto",
      },
    });
    assert.equal(resetRes.projectId, "");
    assert.equal(loadConfig(dir).routes[0].projectId, "");
  } finally {
    if (origLs === undefined) delete process.env.ANTIGRAVITY_LS_ADDRESS;
    else process.env.ANTIGRAVITY_LS_ADDRESS = origLs;
    if (origCsrf === undefined) delete process.env.ANTIGRAVITY_CSRF_TOKEN;
    else process.env.ANTIGRAVITY_CSRF_TOKEN = origCsrf;
    if (origExe === undefined) delete process.env.ANTIGRAVITY_AGENTAPI_EXE;
    else process.env.ANTIGRAVITY_AGENTAPI_EXE = origExe;
    globalThis.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
