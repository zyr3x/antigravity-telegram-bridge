import { el, showToast, getModelOptions } from "../lib/dom.mjs";

// ---------------------------------------------------------------------------
// Tab 4: Events & Lifecycle Hooks
// ---------------------------------------------------------------------------

export function renderEventsConfig(ctx) {
  const { getSnapshot, callAction } = ctx;
  const snapshot = getSnapshot();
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
      el(
        "div",
        { class: "toggle-meta" },
        el("span", { class: "toggle-title", text: title }),
        el("span", { class: "toggle-desc", text: desc })
      ),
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
        "Forum Topic Hub (1 Topic = 1 Chat from #General)",
        "Opening or creating a chat from #General auto-spawns a dedicated Forum Topic named after the chat; sub-topics stay strictly locked 1:1.",
        ev.forumTopicHub !== false,
        (v) => savePatch({ events: { forumTopicHub: v } })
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
  const defModelOpts = getModelOptions(snapshot, cfg.defaultModel || "inherit");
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

  const currentEmbedMode = ev.agentEmbedMode || "photo_miniapp";
  const embedModeSel = el(
    "select",
    {
      id: "agent-embed-mode",
      onChange: (e) => savePatch({ events: { agentEmbedMode: e.target.value } }),
    },
    el("option", {
      value: "photo_miniapp",
      text: "🖼✨ Photo Card + Mini App Button (Recommended)",
      selected: currentEmbedMode === "photo_miniapp",
    }),
    el("option", {
      value: "photo",
      text: "🖼 Photo Card Only (Inline PNG)",
      selected: currentEmbedMode === "photo",
    }),
    el("option", {
      value: "miniapp",
      text: "✨ Mini App + Text Preview (No Browser)",
      selected: currentEmbedMode === "miniapp",
    }),
    el("option", {
      value: "off",
      text: "🔇 Off (Readable Text Fallback Only)",
      selected: currentEmbedMode === "off",
    })
  );

  const currentEmbedTheme = ev.agentEmbedTheme === "light" ? "light" : "dark";
  const embedThemeSel = el(
    "select",
    {
      id: "agent-embed-theme",
      onChange: (e) => savePatch({ events: { agentEmbedTheme: e.target.value } }),
    },
    el("option", { value: "dark", text: "🌙 Dark (Antigravity / Telegram Dark)", selected: currentEmbedTheme === "dark" }),
    el("option", { value: "light", text: "☀️ Light", selected: currentEmbedTheme === "light" })
  );

  container.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-title", text: "Generative UI Cards (<agent-embed>)" }),
      el(
        "div",
        { class: "row-end" },
        el(
          "div",
          { class: "field", style: "flex:1.4" },
          el("label", { for: "agent-embed-mode", text: "HTML Embed Delivery Mode (0 LLM tokens)" }),
          embedModeSel
        ),
        el(
          "div",
          { class: "field", style: "flex:1" },
          el("label", { for: "agent-embed-theme", text: "PNG Card Theme" }),
          embedThemeSel
        )
      )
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
      el(
        "div",
        { class: "field" },
        el("label", { for: "def-model", text: "Default Model for New Telegram Sessions" }),
        defModel
      )
    )
  );

  // Voice & Speech Synthesis (Gemini 3.8 Flash TTS / Zero-Key Local OS Opus)
  const ttsCfg = cfg.tts || {};
  const currentVoiceReplyMode = ev.voiceReplyMode || (ev.voiceReplyOnVoice === false ? "off" : "auto");
  const voiceReplyModeSel = el(
    "select",
    {
      id: "voice-reply-mode",
      onChange: (e) => savePatch({ events: { voiceReplyMode: e.target.value } }),
    },
    el("option", {
      value: "auto",
      text: "🎤 Auto — Speak back only when user sends voice",
      selected: currentVoiceReplyMode === "auto",
    }),
    el("option", {
      value: "off",
      text: "🔇 Off — Text only (never reply with voice)",
      selected: currentVoiceReplyMode === "off",
    }),
    el("option", {
      value: "always",
      text: "🔊 Always — Include voice bubble on every reply",
      selected: currentVoiceReplyMode === "always",
    }),
    el("option", {
      value: "only",
      text: "🗣 Voice Only — Voice bubble + short caption (no long text)",
      selected: currentVoiceReplyMode === "only",
    })
  );

  const ttsProvider = el(
    "select",
    {
      id: "tts-provider",
      onChange: (e) => savePatch({ tts: { provider: e.target.value } }),
    },
    el("option", {
      value: "auto",
      text: "Auto (Gemini 3.8 TTS if key set, else Local OS Opus)",
      selected: (ttsCfg.provider || "auto") === "auto",
    }),
    el("option", {
      value: "gemini",
      text: "Gemini 3.8 Flash TTS (Studio Neural Voices)",
      selected: ttsCfg.provider === "gemini",
    }),
    el("option", {
      value: "local",
      text: "Local OS Neural TTS + FFmpeg Opus (0 API Keys)",
      selected: ttsCfg.provider === "local",
    })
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
    placeholder: ttsCfg.hasGeminiKey
      ? `Active (${ttsCfg.geminiKeyMasked}) — paste new key to replace`
      : "Optional AIza... key for Gemini 3.8 Flash TTS",
  });

  container.appendChild(
    el(
      "div",
      { class: "card" },
      el("div", { class: "card-title", text: "Voice & Speech Synthesis (TTS)" }),
      el(
        "div",
        { class: "row-end" },
        el(
          "div",
          { class: "field", style: "flex:1" },
          el("label", { for: "voice-reply-mode", text: "Global Voice Reply Behavior (or use /voice per chat)" }),
          voiceReplyModeSel
        ),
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
        el(
          "div",
          { class: "field", style: "flex:1" },
          el("label", { for: "tts-gemini-key", text: "Optional Gemini API Key (gemini-3.8-flash-tts)" }),
          geminiKeyInp
        ),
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
