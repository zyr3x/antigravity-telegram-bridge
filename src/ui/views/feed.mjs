import { el, showToast, relTime } from "../lib/dom.mjs";

// ---------------------------------------------------------------------------
// Tab 5: Live Event Feed & Diagnostics
// ---------------------------------------------------------------------------

export function renderFeed(ctx) {
  const { getSnapshot, callAction, selectTab } = ctx;
  const snapshot = getSnapshot();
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
