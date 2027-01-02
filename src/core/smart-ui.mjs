import { execFileSync } from "node:child_process";
import zlib from "node:zlib";
import { extractHtmlReadableText } from "./embed.mjs";
import { escapeHtml } from "./formatter.mjs";

export const DEFAULT_VIEWER_URL = "https://zyr3x.github.io/antigravity-telegram-bridge/view.html";
export const MAX_WEBAPP_URL_LEN = 7500;

/**
 * Compresses a JSON payload with raw DEFLATE + base64url for zero-server #p=... URL fragments.
 * Note: HTTP #hash fragments are never transmitted to the static hosting server (RFC 3986).
 */
export function encodeUiFragment(payloadObj) {
  const json = JSON.stringify(payloadObj);
  const compressed = zlib.deflateRawSync(Buffer.from(json, "utf8"), { level: 9 });
  return compressed.toString("base64url");
}

export function decodeUiFragment(b64url) {
  const buf = Buffer.from(String(b64url || ""), "base64url");
  const inflated = zlib.inflateRawSync(buf, { maxOutputLength: 2 * 1024 * 1024 });
  return JSON.parse(inflated.toString("utf8"));
}

export function buildViewerUrl(payloadObj, baseUrl = DEFAULT_VIEWER_URL) {
  const encoded = encodeUiFragment(payloadObj);
  return `${baseUrl}#p=${encoded}`;
}

/**
 * Encodes compact form key/value answers into <= 48 chars for `/start ui_<formId>_<b64>` return links.
 */
export function decodeCompactFormSubmission(b64url) {
  try {
    const raw = Buffer.from(String(b64url || ""), "base64url").toString("utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Analyzes an assistant Markdown response to detect structured patterns (Plans, Clarify options, Code changes)
 * so the Stop hook can attach zero-token interactive UI buttons automatically.
 */
export function analyzeAssistantReply(markdown, { hasCwd = false } = {}) {
  const text = String(markdown || "");
  if (!text.trim()) {
    return { kind: "plain", options: [], isPlan: false, isChange: false };
  }

  // 1. Detect Plan responses (## 📋 PLAN, ## PLAN:, # Implementation Plan, etc.)
  const isPlan =
    /^#{1,3}\s*(?:📋\s*)?(?:IMPLEMENTATION\s+)?PLAN\b/im.test(text) ||
    /\bimplementation_plan\.md\b/i.test(text);

  // 2. Detect Clarify / explicit multi-option questions
  // Matches `- **Option A:** ...`, `- Option 1 — ...`, `1. **Option A**` under CLARIFY or question blocks
  const options = [];
  const optionRegex =
    /^(?:[-*•]|\d+\.)\s*\*{0,2}(Option\s+[A-D1-4]|Variant\s+[A-D1-4]|Вариант\s+[А-ГA-D1-4])(?:\s*[:—–-]\s*|\*{0,2}\s*[:—–-]\s*)([^\n]+)/gim;
  let match;
  while ((match = optionRegex.exec(text)) !== null && options.length < 4) {
    const tag = match[1].trim();
    const desc = match[2].replace(/\*+/g, "").trim();
    const shortLabel = desc ? `${tag}: ${desc.slice(0, 22)}${desc.length > 22 ? "…" : ""}` : tag;
    options.push({
      buttonText: shortLabel.slice(0, 34),
      replyValue: `${tag} (${desc.slice(0, 80)})`,
    });
  }

  // 3. Detect code change / completion blocks
  const isChange =
    hasCwd &&
    (/^#{1,3}\s*(?:📝\s*CHANGE|🏁\s*DONE|🐛\s*BUG)\b/im.test(text) ||
      /\*\*Changed:\*\*/i.test(text));

  const kind = options.length >= 2 ? "clarify" : isPlan ? "plan" : isChange ? "change" : "plain";
  return { kind, options, isPlan, isChange };
}

/**
 * Builds the inline keyboard rows for a reply deck (combining pagination + smart action buttons).
 */
export function buildDeckKeyboard(deck, pageIndex = 0) {
  const rows = [];
  const totalPages = deck.pages?.length || 1;

  // 1. Pagination controls if multi-page
  if (totalPages > 1) {
    const navRow = [];
    if (pageIndex > 0) {
      navRow.push({ text: "◀ Prev", callback_data: `sui:pg:${deck.id}:${pageIndex - 1}` });
    }
    navRow.push({
      text: `📄 ${pageIndex + 1} / ${totalPages}`,
      callback_data: `sui:noop:${deck.id}`,
    });
    if (pageIndex < totalPages - 1) {
      navRow.push({ text: "Next ▶", callback_data: `sui:pg:${deck.id}:${pageIndex + 1}` });
    }
    rows.push(navRow);
  }

  // 2. Smart contextual action buttons
  if (deck.smart?.options?.length >= 2) {
    for (let i = 0; i < deck.smart.options.length; i += 2) {
      rows.push(
        deck.smart.options.slice(i, i + 2).map((opt, offset) => ({
          text: `🔘 ${opt.buttonText}`,
          callback_data: `sui:opt:${deck.id}:${i + offset}`,
        }))
      );
    }
  } else if (deck.smart?.isPlan) {
    rows.push([
      { text: "✅ Proceed", callback_data: `sui:plan_ok:${deck.id}` },
      { text: "✏️ Revise", callback_data: `sui:plan_rev:${deck.id}` },
    ]);
  }

  // 3. Utility row (Git Diff on code changes + .md download on multi-page or plan)
  const utilRow = [];
  if (deck.smart?.isChange && deck.cwd) {
    utilRow.push({ text: "📊 Git Diff", callback_data: `sui:diff:${deck.id}` });
  }
  if (totalPages > 1 || deck.smart?.isPlan) {
    utilRow.push({ text: "📥 Full .md", callback_data: `sui:dl:${deck.id}` });
  }
  if (utilRow.length > 0) {
    rows.push(utilRow);
  }

  return rows.length > 0 ? { inline_keyboard: rows } : null;
}

/**
 * Collects a compact git diff payload from a workspace directory (0 LLM tokens).
 */
export function collectWorkspaceGitDiff(cwd, maxBytes = 14_000) {
  if (!cwd) return null;
  try {
    let raw = execFileSync("git", ["-C", cwd, "diff", "--no-color", "-U2"], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    let label = "Working Tree Diff";

    if (!raw) {
      raw = execFileSync("git", ["-C", cwd, "show", "--no-color", "--format=short", "-U2", "HEAD"], {
        encoding: "utf8",
        timeout: 5000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      label = "Latest Commit (HEAD)";
    }

    if (!raw) return null;

    const stat = execFileSync(
      "git",
      ["-C", cwd, ...(label.startsWith("Latest") ? ["show", "--stat", "--format="] : ["diff", "--stat"])],
      { encoding: "utf8", timeout: 4000, stdio: ["ignore", "pipe", "ignore"] }
    ).trim();

    const truncated = raw.length > maxBytes ? raw.slice(0, maxBytes) + "\n... [truncated]" : raw;
    return { label, stat, patch: truncated, files: parseUnifiedDiffFiles(truncated) };
  } catch {
    return null;
  }
}

export function parseUnifiedDiffFiles(patchText) {
  const files = [];
  const blocks = String(patchText || "").split(/^diff --git /m).filter(Boolean);
  for (const block of blocks.slice(0, 25)) {
    const lines = block.split("\n");
    const header = lines[0] || "";
    const m = header.match(/b\/(.+)$/);
    const name = m ? m[1].trim() : header.trim().slice(0, 60) || "file";
    let additions = 0;
    let deletions = 0;
    const hunks = [];
    for (const line of lines.slice(1)) {
      if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("index ")) continue;
      if (line.startsWith("+")) additions++;
      else if (line.startsWith("-")) deletions++;
      if (hunks.length < 120) hunks.push(line);
    }
    files.push({ name, additions, deletions, lines: hunks });
  }
  return files;
}

/**
 * Formats a concise Telegram HTML preview message for a declarative `telegram_ui` widget.
 */
export function renderWidgetTelegramPreview(spec) {
  const { kind, title, summary, data = {} } = spec;
  const icons = {
    table: "📊",
    chart: "📈",
    diff: "🧩",
    cards: "🗂",
    form: "🎛",
    html: "🖼",
  };
  const lines = [`${icons[kind] || "✨"} <b>${escapeHtml(title || "Interactive View")}</b>`];
  if (summary) lines.push(escapeHtml(summary));

  if (kind === "table") {
    const cols = Array.isArray(data.columns) ? data.columns : [];
    const rows = Array.isArray(data.rows) ? data.rows : [];
    lines.push("");
    lines.push(`<i>${rows.length} row(s) · ${cols.length} column(s)</i>`);
    for (const r of rows.slice(0, 3)) {
      const cells = Array.isArray(r) ? r : cols.map((c) => r?.[c] ?? "");
      lines.push(`• <code>${escapeHtml(cells.slice(0, 3).join(" │ ").slice(0, 80))}</code>`);
    }
    if (rows.length > 3) lines.push(`<i>… +${rows.length - 3} more in Interactive UI</i>`);
  } else if (kind === "chart") {
    const items = Array.isArray(data.items) ? data.items : [];
    const maxVal = Math.max(1, ...items.map((i) => Number(i.value) || 0));
    lines.push("");
    for (const it of items.slice(0, 5)) {
      const val = Number(it.value) || 0;
      const bars = "█".repeat(Math.max(1, Math.round((val / maxVal) * 10)));
      lines.push(`<code>${bars.padEnd(10, "░")}</code> <b>${escapeHtml(it.label)}</b>: ${escapeHtml(it.displayValue ?? val)}`);
    }
  } else if (kind === "diff") {
    const files = Array.isArray(data.files) ? data.files : [];
    const adds = files.reduce((a, f) => a + (f.additions || 0), 0);
    const dels = files.reduce((a, f) => a + (f.deletions || 0), 0);
    lines.push("");
    lines.push(`<i>${files.length} file(s) · +${adds} / -${dels}</i>`);
    for (const f of files.slice(0, 4)) {
      lines.push(`• <code>${escapeHtml(f.name)}</code> (<b>+${f.additions || 0}</b> / <b>-${f.deletions || 0}</b>)`);
    }
  } else if (kind === "cards") {
    const items = Array.isArray(data.items) ? data.items : [];
    lines.push("");
    for (const it of items.slice(0, 4)) {
      const badge = it.badge ? ` [${escapeHtml(it.badge)}]` : "";
      lines.push(`• <b>${escapeHtml(it.title || "Item")}</b>${badge}${it.body ? ` — ${escapeHtml(String(it.body).slice(0, 70))}` : ""}`);
    }
  } else if (kind === "form") {
    const fields = Array.isArray(data.fields) ? data.fields : [];
    lines.push("");
    lines.push(`<i>${fields.length} interactive field(s) — open below to configure &amp; submit</i>`);
  } else if (kind === "html") {
    const readable = extractHtmlReadableText(data.html || "", 700);
    if (readable) {
      const previewLines = readable
        .split("\n")
        .filter((ln) => ln.trim() && ln.trim() !== String(title || "").trim())
        .slice(0, 6);
      if (previewLines.length > 0) {
        lines.push("");
        for (const ln of previewLines) {
          lines.push(escapeHtml(ln.slice(0, 140)));
        }
      }
    }
  }

  return lines.join("\n");
}
