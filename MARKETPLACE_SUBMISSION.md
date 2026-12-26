# Antigravity Marketplace Submission Kit — Telegram Bridge

Ready-to-paste fields for the official [Antigravity Marketplace Partner Intake Form](https://forms.gle/2EX5RFYPoJe1UgxR9).

## 1. Publisher & Plugin Identity

- **Plugin `name`:** `telegram-bridge`
- **Display Name:** `Telegram Bridge` *(complies with Marketplace branding rules — no `Antigravity` / `Plugin` / `MCP` prefix or suffix)*
- **Version:** `2.0.0`
- **Publisher / Author:** `zyr3x` (`https://github.com/zyr3x`)
- **License:** `MIT`
- **Repository URL:** `https://github.com/zyr3x/antigravity-telegram-bridge`
- **Homepage / Docs URL:** `https://zyr3x.github.io/antigravity-telegram-bridge/` *(enable GitHub Pages from `main` → `/docs`)*
- **Privacy Policy URL:** `https://zyr3x.github.io/antigravity-telegram-bridge/privacy.html`

## 2. Short Description (154 chars)

Event-driven Telegram hub for AI teams: multi-chat & Forum Topic routing, capture-to-prompt inbox, alert channels, decision buttons, and zero idle tokens.

## 3. Suggested Starter Prompts (3)

1. `Open the Telegram Bridge dashboard to pair my bot in 20 seconds`
2. `Show my Telegram multi-chat routes and bind this conversation to a Forum Topic`
3. `Ask my team in Telegram for deployment sign-off with Approve and Cancel buttons`

## 4. Differentiation Pitch (For Marketplace Reviewers)

Unlike 1:1 mobile remote control, **Telegram Bridge** turns Telegram into a **local-first, zero-idle-token team & automation hub**:
- **Zero Idle Tokens:** Persistent Node.js Sidecar (`getUpdates` long-polling) + Lifecycle Hooks (`Stop`, `PreToolUse`, `PostToolUse`, `SessionStart`) deliver replies and progress directly from transcripts without burning LLM tokens on polling CRONs or extra tool calls.
- **Multi-Chat & Forum Topics:** Maps Telegram Supergroup Forum Topics 1:1 to isolated Antigravity conversations, plus dedicated `capture_only` and `notifications_only` channels.
- **Capture-to-Prompt Side Panel:** Uses MCP Apps (`updateModelContext`) so photos, PDFs, voice memos, and forwarded requirements from Telegram inject straight into desktop Antigravity conversations as native context pills.
- **Human-in-the-Loop Approvals:** `telegram_ask` sends interactive inline-button decision cards for deployments and unattended workflows.
- **Zero-Friction 20s Onboarding:** Instant-enable plugin + 1-tap `t.me/<bot>?start=pair_XXXX` deep-link pairing (no `@userinfobot`, no `.env`, no webhooks or third-party relays).

## 5. Pre-Submission Checklist

- [ ] Enable GitHub Pages on `zyr3x/antigravity-telegram-bridge` (`Settings → Pages → Deploy from branch → main → /docs`)
- [ ] Run `npm run check` (`build` + `test` + `agy plugin validate --strict .`) and confirm 0 errors / 0 warnings
- [ ] Push `main` and create GitHub Release tag `v2.0.0`
- [ ] Submit via https://forms.gle/2EX5RFYPoJe1UgxR9
