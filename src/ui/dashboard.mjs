import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { z } from "zod";

const ToggleAuxPaneResultSchema = z.object({ isError: z.boolean().optional() }).passthrough();

const FALLBACK_MODEL_OPTIONS = [
  { value: "inherit", label: "Auto (App Default)" },
  { value: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)" },
  { value: "gemini-pro-orchestrator", label: "Orchestrator (Carbon)" },
  { value: "gemini-4-neon-high", label: "Gemini Neon (High)" },
  { value: "gemini-4-neon-xhigh", label: "Gemini Neon (XHigh)" },
  { value: "gemini-4-neon-medium", label: "Gemini Neon (Medium)" },
  { value: "gemini-4-neon-low", label: "Gemini Neon (Low)" },
  { value: "gemini-4-carbon-high", label: "Gemini Carbon (High)" },
  { value: "gemini-4-carbon-medium", label: "Gemini Carbon (Medium)" },
  { value: "gemini-4-carbon-low", label: "Gemini Carbon (Low)" },
  { value: "gemini-helium-high", label: "Gemini Helium (High)" },
  { value: "gemini-helium-medium", label: "Gemini Helium (Medium)" },
  { value: "gemini-4-hydrogen-high", label: "Gemini Hydrogen (High)" },
  { value: "gemini-4-hydrogen-medium", label: "Gemini Hydrogen (Medium)" },
  { value: "gemini-4-hydrogen-low", label: "Gemini Hydrogen (Low)" },
];

function getModelOptions(currentVal = "inherit") {
  const base =
    Array.isArray(snapshot?.availableModels) && snapshot.availableModels.length > 1
      ? snapshot.availableModels
      : FALLBACK_MODEL_OPTIONS;
  if (currentVal && !base.some((m) => m.value === currentVal)) {
    return [...base, { value: currentVal, label: currentVal }];
  }
  return base;
}

const app = new App({ name: "Bridge for Telegram", version: "2.0.0" }, {});

let snapshot = null;
let lastSnapshotSig = "";
let activeTab = "overview";
let pairingPollTimer = null;
let livePollTimer = null;
let liveUpdatesEnabled = true;
let pollInFlight = false;
let hostCaps = {};

// ---------------------------------------------------------------------------
// DOM helpers (safe textContent only — zero unsanitized HTML injection)
// ---------------------------------------------------------------------------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden") {
      node[k] = Boolean(v);
    } else if (k === "value") {
      node.value = String(v);
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function showToast(message, kind = "ok") {
  const bar = document.getElementById("toast-bar");
  bar.className = `toast ${kind}`;
  bar.textContent = message;
  bar.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    bar.hidden = true;
  }, 4200);
}

function relTime(iso) {
  if (!iso) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

// ---------------------------------------------------------------------------
// Server action bridge
// ---------------------------------------------------------------------------

function computeSnapshotSig(snap) {
  if (!snap) return "";
  return JSON.stringify({
    configured: snap.configured,
    daemon: snap.daemon?.status,
    pollerAlive: snap.daemon?.pollerAlive,
    pairing: snap.pairing?.code || null,
    routes: snap.config?.routes,
    eventsCfg: snap.config?.events,
    enabled: snap.config?.enabled,
    pollingPaused: snap.config?.pollingPaused,
    admins: snap.config?.admins?.length,
    inboxTop: snap.inbox?.[0]?.id || null,
    inboxLen: snap.inbox?.length || 0,
    evTop: snap.events?.[0]?.id || null,
    modelsLen: snap.availableModels?.length || 0,
    stats: snap.stats,
  });
}

function isUserEditing() {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

async function callAction(action, payload = {}, { silentIfUnchanged = false } = {}) {
  const res = await app.callServerTool({
    name: "ui_action",
    arguments: { action, payload },
  });
  const data = res?.structuredContent || {};
  if (data.snapshot) {
    const nextSig = computeSnapshotSig(data.snapshot);
    const changed = nextSig !== lastSnapshotSig;
    snapshot = data.snapshot;
    lastSnapshotSig = nextSig;
    syncPairingPoller();
    if (!silentIfUnchanged || changed) {
      renderAll();
    } else {
      renderHeader();
    }
  }
  return data;
}

function startLiveAutoRefresh() {
  if (livePollTimer) return;
  livePollTimer = setInterval(async () => {
    if (!liveUpdatesEnabled || document.hidden || pollInFlight || isUserEditing()) return;
    // Pairing poller already refreshes rapidly when pairing is active
    if (pairingPollTimer) return;
    pollInFlight = true;
    try {
      await callAction("get_snapshot", {}, { silentIfUnchanged: true });
    } catch {
      // ignore transient refresh error
    } finally {
      pollInFlight = false;
    }
  }, 4000);
}

async function openExternal(url) {
  if (!/^https:\/\//i.test(String(url || ""))) return;
  if (hostCaps?.openLinks) {
    try {
      await app.openLink({ url });
      return;
    } catch {
      // fall through
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

async function openLocalFile(localPath) {
  const norm = String(localPath || "");
  if (!norm) return;
  const uri = encodeURI(`file://${norm.startsWith("/") ? "" : "/"}${norm}`);
  try {
    const res = await app.request(
      {
        method: "com.google.antigravity/toggle-aux-pane",
        params: { tabType: "fileView", uri },
      },
      ToggleAuxPaneResultSchema
    );
    if (res?.isError) showToast(`Saved at ${localPath}`, "ok");
  } catch {
    showToast(`Saved at ${localPath}`, "ok");
  }
}

function syncPairingPoller() {
  const shouldPoll = Boolean(snapshot?.pairing?.code && snapshot?.config?.hasToken);
  if (shouldPoll && !pairingPollTimer) {
    pairingPollTimer = setInterval(async () => {
      try {
        const res = await callAction("poll_pairing_once");
        if (res?.snapshot?.configured && !res?.snapshot?.pairing) {
          showToast("Telegram paired successfully!", "ok");
          clearInterval(pairingPollTimer);
          pairingPollTimer = null;
        }
      } catch {
        // ignore transient poll errors
      }
    }, 2600);
  } else if (!shouldPoll && pairingPollTimer) {
    clearInterval(pairingPollTimer);
    pairingPollTimer = null;
  }
}

// ---------------------------------------------------------------------------
// Accessible Tabs (Arrow navigation + beforematch for hidden=until-found)
// ---------------------------------------------------------------------------

const TAB_IDS = ["overview", "inbox", "routes", "events", "feed"];

function selectTab(tabName, { focus = false } = {}) {
  if (!TAB_IDS.includes(tabName)) tabName = "overview";
  activeTab = tabName;
  for (const id of TAB_IDS) {
    const btn = document.getElementById(`tab-${id}`);
    const panel = document.getElementById(`panel-${id}`);
    const selected = id === tabName;
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
    if (selected) {
      panel.hidden = false;
      btn.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (focus) btn.focus();
    } else {
      panel.hidden = "until-found";
    }
  }
}

function initTabs() {
  const tablist = document.querySelector('[role="tablist"]');
  for (const id of TAB_IDS) {
    const btn = document.getElementById(`tab-${id}`);
    const panel = document.getElementById(`panel-${id}`);
    btn.addEventListener("click", () => selectTab(id));
    panel.addEventListener("beforematch", () => selectTab(id));
  }
  tablist.addEventListener("keydown", (e) => {
    const idx = TAB_IDS.indexOf(activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      selectTab(TAB_IDS[(idx + 1) % TAB_IDS.length], { focus: true });
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      selectTab(TAB_IDS[(idx - 1 + TAB_IDS.length) % TAB_IDS.length], { focus: true });
    } else if (e.key === "Home") {
      e.preventDefault();
      selectTab(TAB_IDS[0], { focus: true });
    } else if (e.key === "End") {
      e.preventDefault();
      selectTab(TAB_IDS[TAB_IDS.length - 1], { focus: true });
    }
  });
}

// ---------------------------------------------------------------------------
// Header & Status
// ---------------------------------------------------------------------------

function renderHeader() {
  const pill = document.getElementById("status-pill");
  const sub = document.getElementById("status-subtitle");
  const badge = document.getElementById("badge-inbox");

  if (!snapshot) return;

  const inboxCount = snapshot.inbox?.length || 0;
  badge.hidden = inboxCount === 0;
  badge.textContent = String(inboxCount);

  const botUser = snapshot.config?.botInfo?.username ? `@${snapshot.config.botInfo.username}` : null;
  if (!snapshot.config?.hasToken) {
    pill.className = "pill pill-warn";
    pill.textContent = "Setup needed";
    sub.textContent = "Connect your Telegram bot in 20 seconds";
  } else if (!snapshot.configured) {
    pill.className = "pill pill-accent";
    pill.textContent = "Awaiting pair";
    sub.textContent = `${botUser || "Bot"} verified — tap pairing link in Telegram`;
  } else if (!snapshot.config.enabled || snapshot.config.pollingPaused) {
    pill.className = "pill pill-muted";
    pill.textContent = "Paused";
    sub.textContent = `${botUser || "Bot"} · ${snapshot.config.routes.length} route(s)`;
  } else if (snapshot.daemon?.status === "error") {
    pill.className = "pill pill-err";
    pill.textContent = "Error";
    sub.textContent = snapshot.daemon.lastError || "Check Live Feed";
  } else {
    pill.className = "pill pill-ok";
    pill.textContent = snapshot.daemon?.pollerAlive ? "Live · 0 idle tok" : "Ready";
    sub.textContent = `${botUser || "Bot"} · ${snapshot.config.routes.length} route(s) · ${snapshot.config.admins.length} admin(s)`;
  }
}

// ---------------------------------------------------------------------------
// Tab 1: Overview & Zero-Friction Setup Wizard
// ---------------------------------------------------------------------------

function renderWizard(container) {
  const hasToken = snapshot.config?.hasToken;
  const botInfo = snapshot.config?.botInfo;
  const pairing = snapshot.pairing;

  // Legacy v1 .env auto-import banner
  if (!hasToken && snapshot.legacyEnv) {
    container.appendChild(
      el(
        "div",
        { class: "card card-accent" },
        el(
          "div",
          { class: "row-between" },
          el(
            "div",
            {},
            el("div", { class: "card-title", text: "Existing v1 .env detected" }),
            el("div", {
              class: "muted",
              text: `${snapshot.legacyEnv.envPath} (${snapshot.legacyEnv.adminCount} admin IDs)`,
            })
          ),
          el("button", {
            type: "button",
            class: "btn btn-primary btn-sm",
            text: "1-Click Import",
            onClick: async (e) => {
              e.target.disabled = true;
              const r = await callAction("import_legacy_env");
              showToast(r.ok ? "Imported v1 configuration!" : r.error || "Import failed", r.ok ? "ok" : "err");
            },
          })
        )
      )
    );
  }

  // Step 1: Bot Token
  const tokenInput = el("input", {
    type: "password",
    id: "wizard-token",
    placeholder: "7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    autocomplete: "off",
  });

  const step1Form = el(
    "form",
    {
      class: "row-end",
      onSubmit: async (e) => {
        e.preventDefault();
        const val = tokenInput.value.trim();
        if (!val) return showToast("Paste your BotFather token first.", "err");
        const r = await callAction("verify_and_save_token", { token: val });
        if (r.ok) {
          showToast(`Verified @${r.botInfo?.username}! Now tap Step 2 to pair.`, "ok");
        } else {
          showToast(r.error || "Token verification failed.", "err");
        }
      },
    },
    el("div", { class: "field" }, el("label", { for: "wizard-token", text: "Telegram Bot Token" }), tokenInput),
    el("button", { type: "submit", class: "btn btn-primary", text: hasToken ? "Update Token" : "Verify & Connect" })
  );

  container.appendChild(
    el(
      "div",
      { class: `card ${!hasToken ? "card-accent" : ""}` },
      el(
        "div",
        { class: "row-between" },
        el(
          "div",
          { class: "row" },
          el("span", { class: "step-badge", text: hasToken ? "✓" : "1" }),
          el(
            "div",
            {},
            el("div", {
              class: "card-title",
              text: hasToken ? `Bot Connected: @${botInfo?.username}` : "Create & Connect Your Bot",
            }),
            el("div", {
              class: "muted",
              text: hasToken
                ? `Token stored locally (${snapshot.config.botTokenMasked}) · mode 0600`
                : "Create a bot with @BotFather (takes 10s), then paste the token below.",
            })
          )
        ),
        !hasToken &&
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Open @BotFather ↗",
            onClick: () => openExternal("https://t.me/BotFather?start=newbot"),
          })
      ),
      step1Form
    )
  );

  // Step 2: 1-Tap Deep-Link Pairing (NO @userinfobot required!)
  if (hasToken) {
    const pairBody = el("div", { class: "pairing-box" });
    if (pairing?.deepLink) {
      pairBody.append(
        el(
          "div",
          { class: "row-between" },
          el("div", {}, el("div", { class: "tiny", text: "ONE-TIME PAIRING CODE (10 MIN)" }), el("div", { class: "pairing-code", text: pairing.code })),
          el("button", {
            type: "button",
            class: "btn btn-primary",
            text: "Pair in Telegram ↗",
            onClick: () => openExternal(pairing.deepLink),
          })
        ),
        el("div", {
          class: "muted",
          text: `Click "Pair in Telegram" and tap Start — your Chat ID is auto-detected (no @userinfobot needed!). Listening automatically…`,
        }),
        el(
          "div",
          { class: "row" },
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Check Now",
            onClick: async () => {
              const r = await callAction("poll_pairing_once");
              if (r.snapshot?.configured) showToast("Paired!", "ok");
              else showToast("Waiting for you to tap Start in Telegram…", "ok");
            },
          }),
          el("button", {
            type: "button",
            class: "btn btn-ghost btn-sm",
            text: "Regenerate Code",
            onClick: () => callAction("start_pairing"),
          })
        )
      );
    } else {
      pairBody.append(
        el("button", {
          type: "button",
          class: "btn btn-primary",
          text: "Generate 1-Tap Pairing Link",
          onClick: () => callAction("start_pairing"),
        })
      );
    }

    // Manual Admin ID fallback inside <details>
    const manualIdInput = el("input", { type: "text", id: "manual-admin-id", placeholder: "e.g. 123456789" });
    const manualDetails = el(
      "details",
      {},
      el("summary", { text: "Or enter Telegram User ID manually" }),
      el(
        "form",
        {
          class: "row",
          style: "margin-top:8px",
          onSubmit: async (e) => {
            e.preventDefault();
            const r = await callAction("add_admin_manual", { adminId: manualIdInput.value });
            showToast(r.ok ? "Admin added!" : r.error || "Invalid ID", r.ok ? "ok" : "err");
          },
        },
        el("div", { class: "field" }, manualIdInput),
        el("button", { type: "submit", class: "btn", text: "Add ID" })
      )
    );

    container.appendChild(
      el(
        "div",
        { class: "card card-accent" },
        el(
          "div",
          { class: "row" },
          el("span", { class: "step-badge", text: "2" }),
          el(
            "div",
            {},
            el("div", { class: "card-title", text: "1-Tap Pair Your Telegram Account" }),
            el("div", { class: "muted", text: "Auto-captures your User ID, registers slash commands, and creates your primary route." })
          )
        ),
        pairBody,
        manualDetails
      )
    );
  }
}

function renderOverview() {
  const container = document.getElementById("view-overview");
  container.replaceChildren();
  if (!snapshot) return;

  if (!snapshot.configured) {
    renderWizard(container);
    return;
  }

  const cfg = snapshot.config;
  const stats = snapshot.stats;

  // KPI strip
  container.appendChild(
    el(
      "div",
      { class: "kpi-grid" },
      el("div", { class: "kpi" }, el("div", { class: "kpi-val", text: `~${(stats.estimatedTokensSaved || 0).toLocaleString()}` }), el("div", { class: "kpi-label", text: "Est. Tokens Saved" })),
      el("div", { class: "kpi" }, el("div", { class: "kpi-val", text: String(cfg.routes.length) }), el("div", { class: "kpi-label", text: "Active Routes" })),
      el("div", { class: "kpi" }, el("div", { class: "kpi-val", text: String(stats.hookDeliveries || 0) }), el("div", { class: "kpi-label", text: "0-Token Hook Replies" })),
      el("div", { class: "kpi" }, el("div", { class: "kpi-val", text: String(stats.localCommandsHandled || 0) }), el("div", { class: "kpi-label", text: "0-Token Local Cmds" }))
    )
  );

  // Control Bar Card
  const isPaused = !cfg.enabled || cfg.pollingPaused;
  container.appendChild(
    el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "row-between" },
        el(
          "div",
          {},
          el("div", { class: "card-title", text: `@${cfg.botInfo?.username || "telegram_bot"}` }),
          el("div", {
            class: "muted",
            text: `Poller: ${snapshot.daemon.pollerAlive ? `${snapshot.daemon.pollerOwner} (active)` : snapshot.daemon.status} · Token: ${cfg.botTokenMasked}`,
          })
        ),
        el(
          "div",
          { class: "row" },
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: isPaused ? "▶ Resume" : "⏸ Pause",
            onClick: async () => {
              await callAction("toggle_bridge", { enabled: true, pollingPaused: !isPaused });
              showToast(isPaused ? "Bridge resumed" : "Bridge paused", "ok");
            },
          }),
          el("button", {
            type: "button",
            class: "btn btn-primary btn-sm",
            text: "Send Test Ping",
            onClick: async () => {
              const r = await callAction("send_test_ping");
              showToast(r.ok ? "Test ping delivered to Telegram!" : r.error || "Ping failed", r.ok ? "ok" : "err");
            },
          })
        )
      )
    )
  );

  // Quick Send Message Card (IME-safe Enter-to-submit!)
  const routeSelect = el(
    "select",
    { id: "qs-route", "aria-label": "Target route" },
    ...(cfg.routes.length > 0
      ? cfg.routes.map((r) =>
          el("option", { value: r.id, text: `${r.label}${r.threadId ? ` (#${r.threadId})` : ""}` })
        )
      : [el("option", { value: "", text: "Primary Admin" })])
  );
  const levelSelect = el(
    "select",
    { id: "qs-level", "aria-label": "Message level" },
    el("option", { value: "none", text: "Plain" }),
    el("option", { value: "info", text: "🔵 Info" }),
    el("option", { value: "success", text: "🟢 Success" }),
    el("option", { value: "warning", text: "🟡 Warning" }),
    el("option", { value: "critical", text: "🔴 Critical" })
  );
  const msgInput = el("textarea", {
    id: "qs-text",
    placeholder: "Send a quick message to Telegram… (Enter to send, Shift+Enter for newline)",
  });

  const qsForm = el(
    "form",
    {
      class: "card",
      onSubmit: async (e) => {
        e.preventDefault();
        const text = msgInput.value.trim();
        if (!text) return;
        const r = await callAction("quick_send", {
          routeId: routeSelect.value,
          level: levelSelect.value,
          text,
        });
        if (r.ok) {
          msgInput.value = "";
          showToast("Message sent to Telegram!", "ok");
        } else {
          showToast(r.error || "Send failed", "err");
        }
      },
    },
    el("div", { class: "card-title", text: "Quick Send" }),
    el("div", { class: "qs-controls" }, routeSelect, levelSelect),
    el("label", { for: "qs-text", class: "tiny", text: "Markdown supported · auto-escaped for Telegram HTML" }),
    msgInput,
    el("div", { class: "row-between" }, el("span", { class: "tiny", text: "0 LLM tokens used" }), el("button", { type: "submit", class: "btn btn-primary btn-sm", text: "Send Message" }))
  );

  // IME-safe Enter-to-submit per Modern Web Guidance
  msgInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) return;
      qsForm.requestSubmit();
    }
  });
  container.appendChild(qsForm);

  // Authorized Admins & Add Teammate Pairing
  const adminList = el("div", { class: "item-list" });
  for (const a of cfg.admins) {
    adminList.appendChild(
      el(
        "div",
        { class: "feed-row" },
        el(
          "div",
          { class: "feed-main" },
          el("strong", { text: a.username ? `@${a.username} (${a.firstName})` : a.firstName }),
          el("span", { class: "tiny mono", text: `ID ${a.id}` })
        ),
        cfg.admins.length > 1 &&
          el("button", {
            type: "button",
            class: "btn btn-danger btn-sm",
            text: "Remove",
            onClick: () => callAction("remove_admin", { adminId: a.id }),
          })
      )
    );
  }

  const pairTeammateBox = snapshot.pairing?.deepLink
    ? el(
        "div",
        { class: "pairing-box" },
        el(
          "div",
          { class: "row-between" },
          el("span", { class: "mono", text: `Pairing code: ${snapshot.pairing.code}` }),
          el("button", {
            type: "button",
            class: "btn btn-primary btn-sm",
            text: "Open Pair Link ↗",
            onClick: () => openExternal(snapshot.pairing.deepLink),
          })
        )
      )
    : null;

  container.appendChild(
    el(
      "div",
      { class: "card" },
      el(
        "div",
        { class: "card-header" },
        el("h2", { class: "card-title", text: `Authorized Admins (${cfg.admins.length})` }),
        el("button", {
          type: "button",
          class: "btn btn-sm",
          text: "+ Pair Teammate / Device",
          onClick: async () => {
            await callAction("start_pairing");
            showToast("Generated 10-minute pairing link!", "ok");
          },
        })
      ),
      pairTeammateBox,
      adminList
    )
  );
}

// ---------------------------------------------------------------------------
// Tab 2: Capture Inbox (Attach-to-Prompt via updateModelContext!)
// ---------------------------------------------------------------------------

function renderInbox() {
  const container = document.getElementById("view-inbox");
  container.replaceChildren();
  if (!snapshot) return;

  const items = snapshot.inbox || [];
  const canAttach = Boolean(hostCaps?.updateModelContext);
  const canMessage = Boolean(hostCaps?.message);

  container.appendChild(
    el(
      "div",
      { class: "row-between" },
      el("div", { class: "card-title", text: "Capture-to-Context Inbox" }),
      el("span", { class: "tiny", text: "Forward photos, PDFs or notes → Attach to Prompt" })
    )
  );

  if (items.length === 0) {
    container.appendChild(
      el(
        "div",
        { class: "card empty-state" },
        el("div", { text: "📥 Inbox is empty" }),
        el("div", {
          class: "muted",
          text: "Send a photo, document, or note to your Telegram bot — or switch a route to Capture Only mode for zero-token mobile intake.",
        })
      )
    );
    return;
  }

  const list = el("div", { class: "item-list" });
  for (const item of items) {
    const contextText = [
      `[Telegram Inbox · ${item.routeLabel} · from ${item.fromName} · ${item.ts}]`,
      item.text || "",
      item.attachment ? `Attached ${item.attachment.fileType}: ${item.attachment.localPath}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const actions = el("div", { class: "row" });

    if (canAttach) {
      actions.appendChild(
        el("button", {
          type: "button",
          class: "btn btn-primary btn-sm",
          text: "📎 Attach to Prompt",
          onClick: async () => {
            try {
              await app.updateModelContext({
                content: [
                  {
                    type: "text",
                    text: contextText,
                    _meta: {
                      "com.google.antigravity/ui": {
                        label: `TG: ${(item.text || item.attachment?.fileName || "Attachment").slice(0, 28)}`,
                        description: `From ${item.fromName} in ${item.routeLabel}`,
                      },
                    },
                  },
                ],
              });
              showToast("Attached as context pill to your next prompt!", "ok");
            } catch (err) {
              showToast(`Could not attach context: ${err?.message || err}`, "err");
            }
          },
        })
      );
    }

    if (canMessage) {
      actions.appendChild(
        el("button", {
          type: "button",
          class: "btn btn-sm",
          text: "🚀 New Agent Task",
          onClick: async () => {
            try {
              await app.sendMessage({
                role: "user",
                content: { type: "text", text: contextText },
                _meta: { "com.google.antigravity/message": { target: "new" } },
              });
              showToast("Started a new Antigravity conversation from this item!", "ok");
            } catch (err) {
              showToast(`Could not start task: ${err?.message || err}`, "err");
            }
          },
        })
      );
    }

    if (item.attachment?.localPath) {
      actions.appendChild(
        el("button", {
          type: "button",
          class: "btn btn-sm",
          text: `📄 ${item.attachment.fileName.slice(0, 22)}`,
          onClick: () => openLocalFile(item.attachment.localPath),
        })
      );
    }

    actions.appendChild(
      el("button", {
        type: "button",
        class: "btn btn-ghost btn-sm",
        text: "Dismiss",
        onClick: () => callAction("dismiss_inbox_item", { id: item.id }),
      })
    );

    list.appendChild(
      el(
        "div",
        { class: "item-card" },
        el(
          "div",
          { class: "row-between" },
          el(
            "div",
            { class: "row" },
            el("span", { class: "pill pill-accent", text: item.routeLabel }),
            el("span", { class: "tiny", text: item.fromName })
          ),
          el("span", { class: "tiny", text: relTime(item.ts) })
        ),
        item.text && el("div", { text: item.text }),
        item.attachment &&
          el("div", {
            class: "tiny mono",
            text: `📎 ${item.attachment.fileType}: ${item.attachment.localPath}`,
          }),
        actions
      )
    );
  }

  container.appendChild(list);
}

// ---------------------------------------------------------------------------
// Tab 3: Multi-Chat & Telegram Forum Topics Router
// ---------------------------------------------------------------------------

function renderRoutes() {
  const container = document.getElementById("view-routes");
  container.replaceChildren();
  if (!snapshot) return;

  const cfg = snapshot.config;
  const sessions = snapshot.sessions || [];
  const currentConvId = snapshot.diagnostics?.currentConversationId;

  const list = el("div", { class: "item-list" });

  for (const r of cfg.routes) {
    const modeSel = el(
      "select",
      {
        "aria-label": `Mode for ${r.label}`,
        onChange: (e) => callAction("upsert_route", { ...r, mode: e.target.value }),
      },
      el("option", { value: "interactive", text: "💬 Interactive (2-way)", selected: r.mode === "interactive" }),
      el("option", { value: "capture_only", text: "📥 Capture Only (0 tok)", selected: r.mode === "capture_only" }),
      el("option", { value: "notifications_only", text: "🔔 Alerts Only (1-way)", selected: r.mode === "notifications_only" })
    );

    const convOptions = [
      el("option", { value: "", text: "Auto (new on next msg)", selected: !r.conversationId }),
      ...sessions.map((s) =>
        el("option", {
          value: s.id,
          text: `${s.title.slice(0, 32)} (${s.id.slice(0, 6)})`,
          selected: r.conversationId === s.id,
        })
      ),
    ];
    if (r.conversationId && !sessions.some((s) => s.id === r.conversationId)) {
      convOptions.push(
        el("option", {
          value: r.conversationId,
          text: `Bound (${r.conversationId.slice(0, 8)})`,
          selected: true,
        })
      );
    }

    const convSel = el(
      "select",
      {
        "aria-label": `Conversation for ${r.label}`,
        onChange: (e) => callAction("upsert_route", { ...r, conversationId: e.target.value || null }),
      },
      ...convOptions
    );

    const modelOpts = getModelOptions(r.model || "inherit");
    const modelSel = el(
      "select",
      {
        "aria-label": `Model for ${r.label}`,
        onChange: (e) => callAction("upsert_route", { ...r, model: e.target.value }),
      },
      ...modelOpts.map((m) =>
        el("option", { value: m.value, text: m.label, selected: (r.model || "inherit") === m.value })
      )
    );

    const voiceModeOpts = [
      { value: "inherit", label: "Inherit Global Setting" },
      { value: "auto", label: "🎤 Auto (Voice → Voice)" },
      { value: "off", label: "🔇 Off — Text Only" },
      { value: "always", label: "🔊 Always Speak" },
      { value: "only", label: "🗣 Voice Bubble Only" },
    ];
    const voiceSel = el(
      "select",
      {
        "aria-label": `Voice mode for ${r.label}`,
        onChange: (e) => callAction("upsert_route", { ...r, voiceMode: e.target.value }),
      },
      ...voiceModeOpts.map((v) =>
        el("option", { value: v.value, text: v.label, selected: (r.voiceMode || "inherit") === v.value })
      )
    );

    list.appendChild(
      el(
        "div",
        { class: "card" },
        el(
          "div",
          { class: "row-between" },
          el(
            "div",
            {},
            el("div", { class: "card-title", text: r.label }),
            el("div", {
              class: "tiny mono",
              text: `chat ${r.chatId}${r.threadId != null ? ` · topic #${r.threadId}` : ""} · ${r.chatType}`,
            })
          ),
          el(
            "div",
            { class: "row" },
            currentConvId &&
              r.conversationId !== currentConvId &&
              el("button", {
                type: "button",
                class: "btn btn-sm",
                text: "Bind This Chat",
                onClick: async () => {
                  await callAction("upsert_route", { ...r, conversationId: currentConvId });
                  showToast(`Bound "${r.label}" to current conversation!`, "ok");
                },
              }),
            el("button", {
              type: "button",
              class: "btn btn-sm",
              text: "Ping",
              onClick: async () => {
                const res = await callAction("send_test_ping", { routeId: r.id });
                showToast(res.ok ? `Pinged ${r.label}` : res.error || "Failed", res.ok ? "ok" : "err");
              },
            }),
            el("button", {
              type: "button",
              class: "btn btn-danger btn-sm",
              text: "Delete",
              onClick: () => callAction("delete_route", { id: r.id }),
            })
          )
        ),
        el(
          "div",
          { class: "route-grid" },
          el("div", { class: "field" }, el("label", { text: "Route Mode" }), modeSel),
          el("div", { class: "field" }, el("label", { text: "Linked Conversation" }), convSel),
          el("div", { class: "field" }, el("label", { text: "Model Tier" }), modelSel),
          el("div", { class: "field" }, el("label", { text: "Voice Replies" }), voiceSel)
        ),
        el(
          "div",
          { class: "check-row" },
          el(
            "label",
            { class: "check-label" },
            el("input", {
              type: "checkbox",
              class: "toggle-input",
              checked: r.autoReply !== false,
              onChange: (e) => callAction("upsert_route", { ...r, autoReply: e.target.checked }),
            }),
            el("span", { text: "Auto-reply on turn completion (0 tokens)" })
          ),
          el(
            "label",
            { class: "check-label" },
            el("input", {
              type: "checkbox",
              class: "toggle-input",
              checked: r.liveProgress !== false,
              onChange: (e) => callAction("upsert_route", { ...r, liveProgress: e.target.checked }),
            }),
            el("span", { text: "Live progress edits" })
          ),
          (r.chatType === "group" || r.chatType === "supergroup") &&
            el(
              "label",
              { class: "check-label" },
              el("input", {
                type: "checkbox",
                class: "toggle-input",
                checked: Boolean(r.mentionOnly),
                onChange: (e) => callAction("upsert_route", { ...r, mentionOnly: e.target.checked }),
              }),
              el("span", { text: "Group: @mention / reply only" })
            )
        )
      )
    );
  }

  if (cfg.routes.length === 0) {
    list.appendChild(
      el(
        "div",
        { class: "card empty-state" },
        el("div", { text: "No routes registered yet." }),
        el("div", { class: "muted", text: "Tip: Add your bot to a Telegram Forum Supergroup and send /bind in any topic — it auto-appears here!" })
      )
    );
  }
  container.appendChild(list);

  // Add Route / Channel form
  const addLabel = el("input", { type: "text", id: "nr-label", placeholder: "#alerts-prod or Team Group" });
  const addChatId = el("input", { type: "text", id: "nr-chat", placeholder: "-1001234567890" });
  const addThreadId = el("input", { type: "number", id: "nr-thread", placeholder: "Optional topic ID" });
  const addMode = el(
    "select",
    { id: "nr-mode" },
    el("option", { value: "interactive", text: "Interactive (2-way)" }),
    el("option", { value: "capture_only", text: "Capture Only (0 tok)" }),
    el("option", { value: "notifications_only", text: "Alerts Only (1-way)" })
  );

  container.appendChild(
    el(
      "form",
      {
        class: "card",
        onSubmit: async (e) => {
          e.preventDefault();
          const res = await callAction("upsert_route", {
            label: addLabel.value,
            chatId: addChatId.value,
            threadId: addThreadId.value,
            mode: addMode.value,
          });
          if (res.ok) {
            addLabel.value = "";
            addChatId.value = "";
            addThreadId.value = "";
            showToast("Route added!", "ok");
          } else {
            showToast(res.error || "Could not add route", "err");
          }
        },
      },
      el("div", { class: "card-title", text: "+ Add Chat / Alert Channel / Topic" }),
      el(
        "div",
        { class: "route-grid" },
        el("div", { class: "field" }, el("label", { for: "nr-label", text: "Label" }), addLabel),
        el("div", { class: "field" }, el("label", { for: "nr-chat", text: "Telegram Chat ID" }), addChatId),
        el("div", { class: "field" }, el("label", { for: "nr-thread", text: "Topic ID (optional)" }), addThreadId),
        el("div", { class: "field" }, el("label", { for: "nr-mode", text: "Mode" }), addMode)
      ),
      el("div", { class: "row" }, el("button", { type: "submit", class: "btn btn-primary btn-sm", text: "Save Route" }))
    )
  );

  // Create Forum Topic directly via Telegram API
  const topicChat = el("input", { type: "text", id: "ft-chat", placeholder: "Forum supergroup Chat ID (-100…)" });
  const topicName = el("input", { type: "text", id: "ft-name", placeholder: "e.g. backend-api" });
  container.appendChild(
    el(
      "form",
      {
        class: "card",
        onSubmit: async (e) => {
          e.preventDefault();
          const res = await callAction("create_forum_topic", {
            chatId: topicChat.value,
            name: topicName.value,
          });
          if (res.ok) {
            topicName.value = "";
            showToast(`Created Forum Topic #${res.threadId}!`, "ok");
          } else {
            showToast(res.error || "Could not create topic", "err");
          }
        },
      },
      el("div", { class: "card-title", text: "✨ Create Telegram Forum Topic" }),
      el("div", { class: "muted", text: "Spins up a dedicated Topic in your Forum supergroup and binds it as an isolated route." }),
      el(
        "div",
        { class: "row-end" },
        el("div", { class: "field" }, el("label", { for: "ft-chat", text: "Supergroup Chat ID" }), topicChat),
        el("div", { class: "field" }, el("label", { for: "ft-name", text: "Topic Name" }), topicName),
        el("button", { type: "submit", class: "btn", text: "Create Topic" })
      )
    )
  );
}

// ---------------------------------------------------------------------------
// Tab 4: Events & Lifecycle Hooks
// ---------------------------------------------------------------------------

function renderEventsConfig() {
  const container = document.getElementById("view-events");
  container.replaceChildren();
  if (!snapshot) return;

  const cfg = snapshot.config;
  const ev = cfg.events;

  const savePatch = async (patch) => {
    const r = await callAction("save_events_config", patch);
    if (r.ok) showToast("Saved — applies immediately (no restart)", "ok");
  };

  const makeToggle = (title, desc, checked, onChange) =>
    el(
      "div",
      { class: "toggle-row" },
      el("div", { class: "toggle-meta" }, el("span", { class: "toggle-title", text: title }), el("span", { class: "toggle-desc", text: desc })),
      el("input", { type: "checkbox", class: "toggle-input", checked, onChange: (e) => onChange(e.target.checked) })
    );

  container.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-title", text: "Zero-Token Lifecycle Hooks" }),
      makeToggle(
        "Auto-reply on turn completion (Stop hook)",
        "Extracts final response from transcript and delivers to bound Telegram chat with 0 extra LLM tool calls.",
        ev.autoReplyOnStop,
        (v) => savePatch({ events: { autoReplyOnStop: v } })
      ),
      makeToggle(
        "Smart action buttons on Plans, Questions & Changes",
        "Auto-attaches Proceed / Revise buttons on Plans, Option A–D chips on questions, and interactive Git Diff viewers (0 LLM tokens).",
        ev.smartActionButtons !== false,
        (v) => savePatch({ events: { smartActionButtons: v } })
      ),
      makeToggle(
        "Single-message paginated reader for long replies",
        "Replaces multi-message walls of text with one flip-page Telegram card (◀ Prev · Next ▶ + Full .md download).",
        ev.paginatedReplies !== false,
        (v) => savePatch({ events: { paginatedReplies: v } })
      ),
      makeToggle(
        "Accept incoming voice & audio messages",
        "Downloads and normalizes Telegram voice notes (.ogg Opus) for native AI audio listening; turn off for text-only intake.",
        ev.acceptIncomingVoice !== false,
        (v) => savePatch({ events: { acceptIncomingVoice: v } })
      ),
      makeToggle(
        "Live tool progress indicator (PreToolUse hook)",
        "Edits a single status message in place while the agent runs commands or edits files.",
        ev.liveProgress,
        (v) => savePatch({ events: { liveProgress: v } })
      ),
      makeToggle(
        "Tool & execution error alerts (PostToolUse / Stop)",
        "Pushes immediate warning alerts when a tool call or agent turn fails.",
        ev.errorAlerts,
        (v) => savePatch({ events: { errorAlerts: v } })
      ),
      makeToggle(
        "Watchdog: notify on ALL desktop completions",
        "Push a silent summary to your primary Telegram chat even for unbound Antigravity conversations.",
        ev.notifyAllCompletions,
        (v) => savePatch({ events: { notifyAllCompletions: v } })
      ),
      makeToggle(
        "Watchdog: notify on ALL desktop errors",
        "Alert primary Telegram chat whenever any Antigravity session errors out.",
        ev.notifyAllErrors,
        (v) => savePatch({ events: { notifyAllErrors: v } })
      ),
      makeToggle(
        "Silent delivery for info & routine updates",
        "Delivers non-critical messages without push notification sound.",
        ev.silentInfo,
        (v) => savePatch({ events: { silentInfo: v } })
      )
    )
  );

  // Quiet Hours & Defaults
  const qhStart = el("input", { type: "time", id: "qh-start", value: ev.quietHours?.start || "23:00" });
  const qhEnd = el("input", { type: "time", id: "qh-end", value: ev.quietHours?.end || "08:00" });
  const defModelOpts = getModelOptions(cfg.defaultModel || "inherit");
  const defModel = el(
    "select",
    {
      id: "def-model",
      onChange: (e) => savePatch({ defaultModel: e.target.value }),
    },
    ...defModelOpts.map((m) =>
      el("option", { value: m.value, text: m.label, selected: (cfg.defaultModel || "inherit") === m.value })
    )
  );

  container.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-title", text: "Quiet Hours & Defaults" }),
      makeToggle(
        "Enable Quiet Hours",
        "Automatically mutes push notification sounds during the configured local time window.",
        Boolean(ev.quietHours?.enabled),
        (v) => savePatch({ events: { quietHours: { enabled: v } } })
      ),
      el(
        "div",
        { class: "row-end" },
        el("div", { class: "field" }, el("label", { for: "qh-start", text: "Quiet Start" }), qhStart),
        el("div", { class: "field" }, el("label", { for: "qh-end", text: "Quiet End" }), qhEnd),
        el("button", {
          type: "button",
          class: "btn",
          text: "Save Hours",
          onClick: () => savePatch({ events: { quietHours: { start: qhStart.value, end: qhEnd.value } } }),
        })
      ),
      el("hr", { class: "divider" }),
      el("div", { class: "field" }, el("label", { for: "def-model", text: "Default Model for New Telegram Sessions" }), defModel)
    )
  );

  // Voice & Speech Synthesis (Gemini 3.8 Flash TTS / Zero-Key Local OS Opus)
  const ttsCfg = cfg.tts || {};
  const currentVoiceReplyMode =
    ev.voiceReplyMode || (ev.voiceReplyOnVoice === false ? "off" : "auto");
  const voiceReplyModeSel = el(
    "select",
    {
      id: "voice-reply-mode",
      onChange: (e) => savePatch({ events: { voiceReplyMode: e.target.value } }),
    },
    el("option", { value: "auto", text: "🎤 Auto — Speak back only when user sends voice", selected: currentVoiceReplyMode === "auto" }),
    el("option", { value: "off", text: "🔇 Off — Text only (never reply with voice)", selected: currentVoiceReplyMode === "off" }),
    el("option", { value: "always", text: "🔊 Always — Include voice bubble on every reply", selected: currentVoiceReplyMode === "always" }),
    el("option", { value: "only", text: "🗣 Voice Only — Voice bubble + short caption (no long text)", selected: currentVoiceReplyMode === "only" })
  );

  const ttsProvider = el(
    "select",
    {
      id: "tts-provider",
      onChange: (e) => savePatch({ tts: { provider: e.target.value } }),
    },
    el("option", { value: "auto", text: "Auto (Gemini 3.8 TTS if key set, else Local OS Opus)", selected: (ttsCfg.provider || "auto") === "auto" }),
    el("option", { value: "gemini", text: "Gemini 3.8 Flash TTS (Studio Neural Voices)", selected: ttsCfg.provider === "gemini" }),
    el("option", { value: "local", text: "Local OS Neural TTS + FFmpeg Opus (0 API Keys)", selected: ttsCfg.provider === "local" })
  );

  const voicePresets = [
    { value: "auto", label: "Auto (Language-matched / Kore)" },
    { value: "Kore", label: "Kore (Gemini Studio — Firm)" },
    { value: "Charon", label: "Charon (Gemini Studio — Informative)" },
    { value: "Puck", label: "Puck (Gemini Studio — Upbeat)" },
    { value: "Algenib", label: "Algenib (Gemini Studio — Gravelly)" },
    { value: "Sulafat", label: "Sulafat (Gemini Studio — Warm)" },
    { value: "Milena", label: "Milena (macOS — Russian)" },
    { value: "Samantha", label: "Samantha (macOS — English)" },
  ];
  const ttsVoiceSel = el(
    "select",
    {
      id: "tts-voice",
      onChange: (e) => savePatch({ tts: { voice: e.target.value } }),
    },
    ...voicePresets.map((v) =>
      el("option", { value: v.value, text: v.label, selected: (ttsCfg.voice || "auto") === v.value })
    )
  );

  const geminiKeyInp = el("input", {
    type: "password",
    id: "tts-gemini-key",
    placeholder: ttsCfg.hasGeminiKey ? `Active (${ttsCfg.geminiKeyMasked}) — paste new key to replace` : "Optional AIza... key for Gemini 3.8 Flash TTS",
  });

  container.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-title", text: "Voice & Speech Synthesis (TTS)" }),
      el(
        "div",
        { class: "row-end" },
        el("div", { class: "field", style: "flex:1" }, el("label", { for: "voice-reply-mode", text: "Global Voice Reply Behavior (or use /voice per chat)" }), voiceReplyModeSel),
        el("button", {
          type: "button",
          class: "btn",
          text: "🔊 Test Voice",
          onClick: async () => {
            const res = await callAction("test_voice_tts");
            showToast(res.ok ? `Voice bubble sent (${res.engine || "TTS"})!` : res.error || "Voice test failed", res.ok ? "ok" : "err");
          },
        })
      ),
      el(
        "div",
        { class: "row-end" },
        el("div", { class: "field", style: "flex:1" }, el("label", { for: "tts-provider", text: "Speech Engine" }), ttsProvider),
        el("div", { class: "field", style: "flex:1" }, el("label", { for: "tts-voice", text: "Voice Preset" }), ttsVoiceSel)
      ),
      el(
        "div",
        { class: "row-end" },
        el("div", { class: "field", style: "flex:1" }, el("label", { for: "tts-gemini-key", text: "Optional Gemini API Key (gemini-3.8-flash-tts)" }), geminiKeyInp),
        el("button", {
          type: "button",
          class: "btn",
          text: "Save Key",
          onClick: () => {
            const val = geminiKeyInp.value.trim();
            if (!val) return showToast("Paste a Gemini API key first", "err");
            savePatch({ tts: { geminiApiKey: val } });
            geminiKeyInp.value = "";
          },
        }),
        ttsCfg.geminiKeySource === "stored" &&
          el("button", {
            type: "button",
            class: "btn btn-ghost",
            text: "Clear",
            onClick: () => savePatch({ tts: { clearGeminiKey: true } }),
          })
      )
    )
  );
}

// ---------------------------------------------------------------------------
// Tab 5: Live Event Feed & Diagnostics
// ---------------------------------------------------------------------------

function renderFeed() {
  const container = document.getElementById("view-feed");
  container.replaceChildren();
  if (!snapshot) return;

  const events = snapshot.events || [];
  const feedHeader = el(
    "div",
    { class: "row-between" },
    el("div", { class: "card-title", text: `Recent Events (${events.length})` }),
    el("button", {
      type: "button",
      class: "btn btn-ghost btn-sm",
      text: "Clear Feed",
      onClick: () => callAction("clear_events"),
    })
  );

  const list = el("div", { class: "item-list" });
  if (events.length === 0) {
    list.appendChild(el("div", { class: "muted", text: "No bridge events recorded yet." }));
  } else {
    for (const ev of events.slice(0, 40)) {
      const badgeCls =
        ev.kind?.includes("error") || ev.kind?.includes("conflict")
          ? "pill-err"
          : ev.direction === "in"
            ? "pill-accent"
            : ev.direction === "out"
              ? "pill-ok"
              : "pill-muted";
      list.appendChild(
        el(
          "div",
          { class: "feed-row" },
          el(
            "div",
            { class: "feed-main" },
            el(
              "div",
              { class: "row" },
              el("span", { class: `pill ${badgeCls}`, text: ev.kind || "event" }),
              ev.tokens === 0 && el("span", { class: "pill pill-muted", text: "0 tok" })
            ),
            el("div", { class: "feed-summary", text: ev.summary || "" })
          ),
          el("span", { class: "tiny", text: relTime(ev.ts) })
        )
      );
    }
  }

  container.appendChild(el("div", { class: "card" }, feedHeader, list));

  // Diagnostics & Danger Zone
  const diag = snapshot.diagnostics || {};
  container.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-title", text: "Diagnostics & Privacy" }),
      el("div", { class: "tiny mono", text: `Data dir: ${diag.dataDir || "—"}` }),
      el("div", {
        class: "tiny mono",
        text: `agentapi: ${diag.agentApiAvailable ? diag.agentApiPath : "not detected (CLI mode)"}`,
      }),
      el("div", {
        class: "tiny mono",
        text: `Poller: ${snapshot.daemon.pollerAlive ? `${snapshot.daemon.pollerOwner} (pid ${snapshot.daemon.pid})` : snapshot.daemon.status}`,
      }),
      el("div", {
        class: "muted",
        text: "100% local-first: credentials stay on your machine (chmod 0600) and connect directly to api.telegram.org with no third-party relay.",
      }),
      snapshot.config?.hasToken &&
        el(
          "div",
          { class: "row" },
          el("button", {
            type: "button",
            class: "btn btn-danger btn-sm",
            text: "Disconnect Bot & Reset",
            onClick: async () => {
              await callAction("reset_bot");
              selectTab("overview");
              showToast("Bot disconnected.", "ok");
            },
          })
        )
    )
  );
}

function renderAll() {
  renderHeader();
  renderOverview();
  renderInbox();
  renderRoutes();
  renderEventsConfig();
  renderFeed();
}

// ---------------------------------------------------------------------------
// MCP App Lifecycle
// ---------------------------------------------------------------------------

function applyHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

app.ontoolresult = (result) => {
  const sc = result?.structuredContent;
  if (sc?.snapshot) {
    snapshot = sc.snapshot;
    if (sc.initialTab) selectTab(sc.initialTab);
    syncPairingPoller();
    renderAll();
  }
};

app.onhostcontextchanged = (ctx) => applyHostContext(ctx);

async function boot() {
  initTabs();
  document.getElementById("btn-refresh").addEventListener("click", async () => {
    await callAction("get_snapshot");
    showToast("Refreshed", "ok");
  });

  await app.connect();
  hostCaps = app.getHostCapabilities() || {};
  applyHostContext(app.getHostContext());

  // Always fetch fresh state on open (especially when launched via sidebar/aux_pane with {})
  if (!snapshot) {
    await callAction("get_snapshot");
  }
  startLiveAutoRefresh();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && liveUpdatesEnabled && !isUserEditing()) {
      callAction("get_snapshot", {}, { silentIfUnchanged: true }).catch(() => {});
    }
  });
}

boot().catch((err) => {
  const sub = document.getElementById("status-subtitle");
  if (sub) sub.textContent = `Init error: ${err?.message || err}`;
});
