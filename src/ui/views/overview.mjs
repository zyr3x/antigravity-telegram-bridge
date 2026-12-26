import { el, showToast } from "../lib/dom.mjs";
import { renderWizard } from "./wizard.mjs";

// ---------------------------------------------------------------------------
// Tab 1: Overview & Zero-Friction Setup Wizard
// ---------------------------------------------------------------------------

export function renderOverview(ctx) {
  const { getSnapshot, callAction, openExternal } = ctx;
  const snapshot = getSnapshot();
  const container = document.getElementById("view-overview");
  container.replaceChildren();
  if (!snapshot) return;

  if (!snapshot.configured) {
    renderWizard(container, ctx);
    return;
  }

  const cfg = snapshot.config;
  const stats = snapshot.stats;

  // KPI strip
  container.appendChild(
    el(
      "div",
      { class: "kpi-grid" },
      el(
        "div",
        { class: "kpi" },
        el("div", { class: "kpi-val", text: `~${(stats.estimatedTokensSaved || 0).toLocaleString()}` }),
        el("div", { class: "kpi-label", text: "Est. Tokens Saved" })
      ),
      el(
        "div",
        { class: "kpi" },
        el("div", { class: "kpi-val", text: String(cfg.routes.length) }),
        el("div", { class: "kpi-label", text: "Active Routes" })
      ),
      el(
        "div",
        { class: "kpi" },
        el("div", { class: "kpi-val", text: String(stats.hookDeliveries || 0) }),
        el("div", { class: "kpi-label", text: "0-Token Hook Replies" })
      ),
      el(
        "div",
        { class: "kpi" },
        el("div", { class: "kpi-val", text: String(stats.localCommandsHandled || 0) }),
        el("div", { class: "kpi-label", text: "0-Token Local Cmds" })
      )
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
    el(
      "div",
      { class: "row-between" },
      el("span", { class: "tiny", text: "0 LLM tokens used" }),
      el("button", { type: "submit", class: "btn btn-primary btn-sm", text: "Send Message" })
    )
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
