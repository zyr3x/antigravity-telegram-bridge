import { el, showToast, getModelOptions } from "../lib/dom.mjs";

// ---------------------------------------------------------------------------
// Tab 3: Multi-Chat & Telegram Forum Topics Router
// ---------------------------------------------------------------------------

export function renderRoutes(ctx) {
  const { getSnapshot, callAction } = ctx;
  const snapshot = getSnapshot();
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

    const modelOpts = getModelOptions(snapshot, r.model || "inherit");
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
        el("div", {
          class: "muted",
          text: "Tip: Add your bot to a Telegram Forum Supergroup and send /bind in any topic — it auto-appears here!",
        })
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
      el("div", {
        class: "muted",
        text: "Spins up a dedicated Topic in your Forum supergroup and binds it as an isolated route.",
      }),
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
