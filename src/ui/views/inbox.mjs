import { el, showToast, relTime } from "../lib/dom.mjs";

// ---------------------------------------------------------------------------
// Tab 2: Capture Inbox (Attach-to-Prompt via updateModelContext!)
// ---------------------------------------------------------------------------

export function renderInbox(ctx) {
  const { getSnapshot, getHostCaps, callAction, openLocalFile, app } = ctx;
  const snapshot = getSnapshot();
  const hostCaps = getHostCaps();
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
