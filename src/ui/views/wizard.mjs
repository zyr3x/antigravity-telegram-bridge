import { el, showToast } from "../lib/dom.mjs";

// ---------------------------------------------------------------------------
// Zero-Friction Setup Wizard (Step 1: Bot Token, Step 2: 1-Tap Pairing)
// ---------------------------------------------------------------------------

export function renderWizard(container, ctx) {
  const { getSnapshot, callAction, openExternal } = ctx;
  const snapshot = getSnapshot();
  if (!snapshot) return;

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
          el(
            "div",
            {},
            el("div", { class: "tiny", text: "ONE-TIME PAIRING CODE (10 MIN)" }),
            el("div", { class: "pairing-code", text: pairing.code })
          ),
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
            el("div", {
              class: "muted",
              text: "Auto-captures your User ID, registers slash commands, and creates your primary route.",
            })
          )
        ),
        pairBody,
        manualDetails
      )
    );
  }
}
