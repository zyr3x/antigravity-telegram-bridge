import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { z } from "zod";
import { showToast, computeSnapshotSig, isUserEditing } from "./lib/dom.mjs";
import { renderOverview } from "./views/overview.mjs";
import { renderInbox } from "./views/inbox.mjs";
import { renderRoutes } from "./views/routes.mjs";
import { renderEventsConfig } from "./views/events.mjs";
import { renderFeed } from "./views/feed.mjs";

const ToggleAuxPaneResultSchema = z.object({ isError: z.boolean().optional() }).passthrough();

const app = new App({ name: "Bridge for Telegram", version: "2.5.0" }, {});

let snapshot = null;
let lastSnapshotSig = "";
let activeTab = "overview";
let pairingPollTimer = null;
let livePollTimer = null;
let liveUpdatesEnabled = true;
let pollInFlight = false;
let hostCaps = {};

// ---------------------------------------------------------------------------
// Server action bridge
// ---------------------------------------------------------------------------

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
// Header & View Orchestration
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

const ctx = {
  getSnapshot: () => snapshot,
  getHostCaps: () => hostCaps,
  getLiveUpdatesEnabled: () => liveUpdatesEnabled,
  setLiveUpdatesEnabled: (v) => {
    liveUpdatesEnabled = Boolean(v);
  },
  callAction,
  openExternal,
  openLocalFile,
  selectTab,
  renderAll,
  app,
};

function renderAll() {
  renderHeader();
  renderOverview(ctx);
  renderInbox(ctx);
  renderRoutes(ctx);
  renderEventsConfig(ctx);
  renderFeed(ctx);
}

// ---------------------------------------------------------------------------
// MCP App Lifecycle
// ---------------------------------------------------------------------------

function applyHostContext(hostCtx) {
  if (!hostCtx) return;
  if (hostCtx.theme) applyDocumentTheme(hostCtx.theme);
  if (hostCtx.styles?.variables) applyHostStyleVariables(hostCtx.styles.variables);
}

app.ontoolresult = (result) => {
  const sc = result?.structuredContent;
  if (sc?.snapshot) {
    snapshot = sc.snapshot;
    lastSnapshotSig = computeSnapshotSig(sc.snapshot);
    if (sc.initialTab) selectTab(sc.initialTab);
    syncPairingPoller();
    renderAll();
  }
};

app.onhostcontextchanged = (hostCtx) => applyHostContext(hostCtx);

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
