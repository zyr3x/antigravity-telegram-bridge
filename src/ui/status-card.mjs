import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Telegram Delivery Card", version: "2.0.0" }, {});

function render(data) {
  const root = document.getElementById("root");
  root.replaceChildren();
  if (!data) return;

  const head = document.createElement("div");
  head.className = "head";

  const title = document.createElement("span");
  title.className = "title";
  const badge = document.createElement("span");

  if (data.unconfigured) {
    title.textContent = "Telegram Bridge — Setup Required";
    badge.className = "badge err";
    badge.textContent = "Not Paired";
    head.append(title, badge);
    const p = document.createElement("div");
    p.className = "preview";
    p.textContent = "Open Telegram Bridge in the sidebar to pair your bot in 20 seconds.";
    root.append(head, p);
    return;
  }

  if (data.kind === "ask") {
    title.textContent = `Decision · ${data.targetLabel || "Telegram"}`;
    const answered = data.status === "answered";
    badge.className = `badge ${answered ? "ok" : data.ok ? "pending" : "err"}`;
    badge.textContent = answered ? `Answered by ${data.answeredBy}` : data.ok ? "Awaiting tap" : "Failed";
    head.append(title, badge);

    const q = document.createElement("div");
    q.className = "preview";
    q.textContent = data.question || data.error || "";

    const chips = document.createElement("div");
    chips.className = "chips";
    for (const opt of data.options || []) {
      const c = document.createElement("span");
      c.className = `chip ${answered && data.answer === opt ? "chosen" : ""}`;
      c.textContent = answered && data.answer === opt ? `✓ ${opt}` : opt;
      chips.appendChild(c);
    }
    root.append(head, q, chips);
    return;
  }

  title.textContent = `Telegram → ${data.targetLabel || data.chatId || "Chat"}`;
  badge.className = `badge ${data.ok ? "ok" : "err"}`;
  badge.textContent = data.ok ? "Delivered" : "Failed";
  head.append(title, badge);

  const preview = document.createElement("div");
  preview.className = "preview";
  preview.textContent = data.ok ? data.preview || "Sent" : data.error || "Unknown error";
  root.append(head, preview);
}

app.ontoolresult = (res) => render(res?.structuredContent);
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

app.connect().then(() => {
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
});
