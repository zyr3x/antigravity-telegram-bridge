export const LEVEL_PREFIXES = {
  info: "🔵",
  success: "🟢",
  warning: "🟡",
  critical: "🔴",
  none: "",
};

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, "&quot;");
}

/**
 * Converts Markdown (from Antigravity assistant responses or user messages) into
 * Telegram-safe HTML. Protects code blocks & inline code from mangling, escapes
 * raw < > & so Telegram never fails with 400 "can't parse entities".
 */
export function markdownToTelegramHtml(markdown) {
  if (!markdown) return "";
  const input = String(markdown);
  const placeholders = [];
  const stash = (html) => {
    const idx = placeholders.length;
    placeholders.push(html);
    return `\u0000TGPH${idx}\u0000`;
  };

  // 1. Stash fenced code blocks: ```lang\ncode\n```
  let text = input.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (_m, lang, code) => {
    const trimmed = code.replace(/\n$/, "");
    const cls = lang ? ` class="language-${escapeAttr(lang)}"` : "";
    return stash(`<pre><code${cls}>${escapeHtml(trimmed)}</code></pre>`);
  });

  // 2. Stash inline code: `code`
  text = text.replace(/`([^`\n]+)`/g, (_m, code) => stash(`<code>${escapeHtml(code)}</code>`));

  // 3. Stash markdown links: [label](https://...)
  //    Skip file:// links (turn into bold code labels since Telegram rejects file:// hrefs)
  text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, url) => {
    if (/^https?:\/\//i.test(url) || /^tg:\/\//i.test(url)) {
      return stash(`<a href="${escapeAttr(url)}">${escapeHtml(label)}</a>`);
    }
    return stash(`<code>${escapeHtml(label)}</code>`);
  });

  // 4. Escape all remaining HTML special characters
  text = escapeHtml(text);

  // 5. Headings (# ... ######) -> bold line
  text = text.replace(/^#{1,6}\s+(.+)$/gm, "<b>$1</b>");

  // 6. Blockquotes (&gt; ...) -> <blockquote>
  text = text.replace(/(?:^&gt; ?.*(?:\n|$))+/gm, (block) => {
    const inner = block
      .trimEnd()
      .split("\n")
      .map((line) => line.replace(/^&gt; ?/, ""))
      .join("\n");
    return `<blockquote>${inner}</blockquote>\n`;
  });

  // 7. Bold (**text** or __text__)
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
  text = text.replace(/(?<![\w])__([^_\n]+)__(?![\w])/g, "<b>$1</b>");

  // 8. Strikethrough (~~text~~)
  text = text.replace(/~~([^~\n]+)~~/g, "<s>$1</s>");

  // 9. Italic (*text*)
  text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<i>$1</i>");

  // 10. Restore stashed HTML blocks
  text = text.replace(/\u0000TGPH(\d+)\u0000/g, (_m, i) => placeholders[Number(i)] || "");

  return text.trim();
}

/**
 * Splits raw Markdown into chunks whose converted Telegram HTML fits safely under maxLen (4096).
 * Splitting Markdown BEFORE HTML conversion guarantees balanced HTML tags on every chunk.
 */
export function splitMarkdownForTelegram(markdown, maxHtmlLen = 3900) {
  const raw = String(markdown || "").trim();
  if (!raw) return [];

  if (markdownToTelegramHtml(raw).length <= maxHtmlLen) {
    return [markdownToTelegramHtml(raw)];
  }

  // Conservative raw chunk budget to account for HTML entity/tag expansion
  const rawBudget = Math.floor(maxHtmlLen * 0.78);
  const chunks = [];
  const lines = raw.split("\n");
  let buf = [];
  let inFence = false;
  let fenceLang = "";

  const flush = () => {
    if (buf.length === 0) return;
    let part = buf.join("\n");
    if (inFence) part += "\n```";
    const html = markdownToTelegramHtml(part);
    if (html.length <= maxHtmlLen) {
      chunks.push(html);
    } else {
      // Extreme edge case (e.g. massive line of `<>&`): hard-slice escaped plain text
      const plain = escapeHtml(part);
      for (let i = 0; i < plain.length; i += maxHtmlLen) {
        chunks.push(plain.slice(i, i + maxHtmlLen));
      }
    }
    buf = inFence ? [`\`\`\`${fenceLang}`] : [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^```([a-zA-Z0-9_+-]*)/);
    const candidateLen = buf.join("\n").length + line.length + 1;

    if (candidateLen > rawBudget && buf.length > 0) {
      flush();
    }

    if (line.length > rawBudget) {
      // Split oversized single line cleanly
      for (let i = 0; i < line.length; i += rawBudget) {
        buf.push(line.slice(i, i + rawBudget));
        if (i + rawBudget < line.length) flush();
      }
    } else {
      buf.push(line);
    }

    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceLang = fenceMatch[1] || "";
      } else {
        inFence = false;
        fenceLang = "";
      }
    }
  }

  flush();
  return chunks.filter(Boolean);
}

export function formatWithLevel(text, level = "none") {
  const prefix = LEVEL_PREFIXES[level] || "";
  return prefix ? `${prefix} ${text}` : text;
}
