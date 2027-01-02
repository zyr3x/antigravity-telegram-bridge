import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { isBlockedMediaPath } from "./security.mjs";

const execFileAsync = promisify(execFile);

export const MAX_EMBED_HTML_BYTES = 262_144; // 256 KB cap for inline HTML artifacts
export const MAX_EMBEDS_PER_TURN = 5;
export const MAX_IMAGES_PER_TURN = 4;
export const ANTIGRAVITY_TAILWIND_URL = "https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js";

const ALLOWED_HTML_EXTS = new Set([".html", ".htm"]);
const ALLOWED_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const MD_LOCAL_IMAGE_RE = /(!?)\[([^\]]*)\]\(([^)\s]+)\)/g;

const TAILWIND_SCRIPT_RE =
  /<script\b[^>]*\bsrc\s*=\s*["']https:\/\/www\.gstatic\.com\/antigravity\/web\/dev\/tailwindcss\.min\.js["'][^>]*>\s*<\/script>/gi;

const EMBED_TAG_RE =
  /<agent-embed\b([^>]*?)(?:\/>|>\s*<\/agent-embed>)/gi;

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  bull: "•",
  rarr: "→",
  larr: "←",
  uarr: "↑",
  darr: "↓",
  harr: "↔",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  times: "×",
  plusmn: "±",
  check: "✓",
  cross: "✗",
};

/**
 * Semantic Antigravity Generative UI CSS variables (dark & light themes) matching
 * the host iframe theme tokens documented in generative_ui.
 */
export function buildAntigravityThemeCss(theme = "dark") {
  const isLight = theme === "light";
  const vars = isLight
    ? `
      --background: #ffffff;
      --content: #ffffff;
      --card: #f8fafc;
      --sidebar: #f1f5f9;
      --card-border: #e2e8f0;
      --border: #cbd5e1;
      --foreground: #0f172a;
      --muted-foreground: #64748b;
      --placeholder: #94a3b8;
      --code-foreground: #0369a1;
      --primary: #0284c7;
      --primary-foreground: #ffffff;
      --secondary: #f1f5f9;
      --secondary-foreground: #0f172a;
      --accent: #0284c7;
      --link: #0284c7;
      --success: #16a34a;
      --warning: #ca8a04;
      --error: #dc2626;
      --chart-1: #0284c7;
      --chart-2: #7c3aed;
      --chart-3: #059669;
      --chart-4: #d97706;
      --chart-5: #dc2626;
      --chart-6: #db2777;
    `
    : `
      --background: #0d1117;
      --content: #0d1117;
      --card: #161b22;
      --sidebar: #11161d;
      --card-border: rgba(240, 246, 252, 0.14);
      --border: rgba(240, 246, 252, 0.16);
      --foreground: #e6edf3;
      --muted-foreground: #8b949e;
      --placeholder: #6e7681;
      --code-foreground: #79c0ff;
      --primary: #38bdf8;
      --primary-foreground: #08121f;
      --secondary: #21262d;
      --secondary-foreground: #e6edf3;
      --accent: #58a6ff;
      --link: #58a6ff;
      --success: #3fb950;
      --warning: #d29922;
      --error: #f85149;
      --chart-1: #38bdf8;
      --chart-2: #a78bfa;
      --chart-3: #34d399;
      --chart-4: #fbbf24;
      --chart-5: #f87171;
      --chart-6: #fb7185;
    `;

  return `:root{color-scheme:${isLight ? "light" : "dark"};${vars}}
html,body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;font-size:14px;color:var(--foreground);}`;
}

export function decodeHtmlEntities(text) {
  return String(text || "").replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, body) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? full;
  });
}

function parseSrcAttr(attrs) {
  const m = String(attrs || "").match(/\b(?:src|file|path|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i);
  return m ? (m[1] || m[2] || m[3] || "").trim() : "";
}

/**
 * Converts a file:// URI or local filesystem path to an absolute path.
 * Rejects non-local protocols (http/https/data/javascript) so embeds cannot trigger SSRF.
 */
export function resolveEmbedFilePath(src) {
  let raw = String(src || "").trim();
  if (!raw) return null;
  if (/^file:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      u.hash = "";
      u.search = "";
      return fileURLToPath(u);
    } catch {
      return null;
    }
  }
  // Reject non-file URI schemes (http:, https:, javascript:, data:, etc.)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) && !/^[a-zA-Z]:[\\/]/.test(raw)) {
    return null;
  }
  raw = raw.split("#")[0].split("?")[0];
  return path.resolve(raw);
}

/**
 * Extracts local screenshot/image references from assistant Markdown — supporting both
 * standard Markdown images (`![caption](/path/shot.png)`) and Antigravity clickable file links
 * (`[shot.png](file:///path/shot.png)`) — while skipping code blocks, inline code, and URLs.
 */
export function extractLocalImageRefs(markdown) {
  const input = String(markdown || "");
  if (!input || !/\.(?:png|jpe?g|webp|gif)\b/i.test(input)) {
    return [];
  }

  let masked = input.replace(/```[\s\S]*?```/g, " ");
  masked = masked.replace(/`[^`\n]+`/g, " ");

  const seen = new Set();
  const refs = [];
  let m;
  MD_LOCAL_IMAGE_RE.lastIndex = 0;
  while ((m = MD_LOCAL_IMAGE_RE.exec(masked)) !== null) {
    const isMarkdownImage = m[1] === "!";
    const label = String(m[2] || "").trim();
    const rawTarget = String(m[3] || "").trim().replace(/^<|>$/g, "");
    // Require explicit file:// URI or absolute local path to avoid matching relative repo docs links
    if (!/^(?:file:\/\/|\/|[a-zA-Z]:[\\/])/i.test(rawTarget)) continue;
    const filePath = resolveEmbedFilePath(rawTarget);
    if (!filePath) continue;
    const ext = path.extname(filePath).toLowerCase();
    if (!ALLOWED_IMAGE_EXTS.has(ext)) continue;
    if (seen.has(filePath)) continue;
    seen.add(filePath);
    refs.push({ label, src: rawTarget, filePath, ext, isMarkdownImage });
  }
  return refs;
}

/**
 * Validates that a referenced local image path is safe (not blocked by isBlockedMediaPath),
 * exists on disk as a regular file, and fits within the Telegram upload size cap.
 */
export function resolveSafeLocalImage(srcOrPath, dataDir = "", maxBytes = 10 * 1024 * 1024) {
  const filePath = resolveEmbedFilePath(srcOrPath);
  if (!filePath) {
    return { ok: false, error: "Invalid or non-local image path." };
  }
  const blocked = isBlockedMediaPath(filePath, dataDir);
  if (blocked) {
    return { ok: false, blocked: true, error: blocked };
  }
  const ext = path.extname(filePath).toLowerCase();
  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    return { ok: false, blocked: true, error: `Unsupported image extension (${ext || "none"}).` };
  }
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return { ok: false, error: `Image not found: ${path.basename(filePath)}` };
  }
  if (!stat.isFile() || stat.size <= 0) {
    return { ok: false, error: "Image path is empty or not a regular file." };
  }
  if (stat.size > maxBytes) {
    return { ok: false, error: `Image exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.` };
  }
  return { ok: true, filePath, fileName: path.basename(filePath), ext, bytes: stat.size };
}

/**
 * Extracts <agent-embed src="file:///...html"></agent-embed> tags from Markdown while
 * ignoring tags inside fenced code blocks (```) or inline code spans (`...`).
 */
export function extractAgentEmbeds(markdown) {
  const input = String(markdown || "");
  if (!input || !/<agent-embed\b/i.test(input)) {
    return { cleanMarkdown: input, embeds: [] };
  }

  const placeholders = [];
  const stash = (raw) => {
    const idx = placeholders.length;
    placeholders.push(raw);
    return `\u0000AGCODE${idx}\u0000`;
  };

  let masked = input.replace(/```[\s\S]*?```/g, (m) => stash(m));
  masked = masked.replace(/`[^`\n]+`/g, (m) => stash(m));

  const embeds = [];
  const stripped = masked.replace(EMBED_TAG_RE, (raw, attrs) => {
    const src = parseSrcAttr(attrs);
    if (!src) return raw;
    const filePath = resolveEmbedFilePath(src);
    embeds.push({ raw, src, filePath });
    return "";
  });

  const restored = stripped.replace(/\u0000AGCODE(\d+)\u0000/g, (_m, i) => placeholders[Number(i)] || "");
  const cleanMarkdown = restored.replace(/\n{3,}/g, "\n\n").trim();

  return { cleanMarkdown, embeds };
}

/**
 * Safely validates and loads an HTML artifact referenced by <agent-embed> or telegram_ui(htmlPath).
 * Enforces isBlockedMediaPath(), .html/.htm allowlist, regular file check, and 256 KB size cap.
 */
export function resolveSafeEmbedHtml(srcOrPath, dataDir = "") {
  const filePath = resolveEmbedFilePath(srcOrPath);
  if (!filePath) {
    return { ok: false, error: "Invalid or non-local HTML embed path." };
  }

  const blocked = isBlockedMediaPath(filePath, dataDir);
  if (blocked) {
    return { ok: false, blocked: true, error: blocked };
  }

  const ext = path.extname(filePath).toLowerCase();
  if (!ALLOWED_HTML_EXTS.has(ext)) {
    return {
      ok: false,
      blocked: true,
      error: `Refusing to read non-HTML embed file (${path.basename(filePath)}). Only .html/.htm allowed.`,
    };
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return { ok: false, error: `HTML artifact not found: ${path.basename(filePath)}` };
  }

  if (!stat.isFile()) {
    return { ok: false, error: "HTML embed path is not a regular file." };
  }

  if (stat.size > MAX_EMBED_HTML_BYTES) {
    return {
      ok: false,
      error: `HTML artifact exceeds ${Math.round(MAX_EMBED_HTML_BYTES / 1024)} KB limit.`,
    };
  }

  try {
    const html = fs.readFileSync(filePath, "utf8");
    const fileName = path.basename(filePath);
    const title = extractHtmlTitle(html, fileName);
    const readableText = extractHtmlReadableText(html);
    return { ok: true, filePath, fileName, html, title, readableText, bytes: stat.size };
  } catch (err) {
    return { ok: false, error: `Failed to read HTML artifact: ${err?.message || err}` };
  }
}

/**
 * Extracts a concise, structured plain-text summary from an HTML artifact for Telegram
 * captions, no-browser fallback, and voice TTS sanitization.
 */
export function extractHtmlReadableText(html, maxLen = 1400) {
  let s = String(html || "");
  if (!s.trim()) return "";

  s = s
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "")
    .replace(/<head\b[\s\S]*?<\/head>/gi, "");

  s = s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|section|article|header|footer|aside|main|nav|li|tr|h[1-6]|blockquote|pre)>/gi, "\n")
    .replace(/<hr\b[^>]*\/?>/gi, "\n")
    .replace(/<\/(?:td|th)>/gi, " · ")
    .replace(/<[^>]+>/g, " ");

  s = decodeHtmlEntities(s);

  const lines = s
    .split("\n")
    .map((line) => line.replace(/[ \t\r]+/g, " ").replace(/\s+·\s*$/, "").trim())
    .filter(Boolean);

  const joined = lines.join("\n");
  if (joined.length <= maxLen) return joined;
  return joined.slice(0, Math.max(0, maxLen - 1)).trimEnd() + "…";
}

export function extractHtmlTitle(html, fallbackName = "Interactive Card") {
  const titleMatch = String(html || "").match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const clean = decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, " ").trim();
    if (clean) return clean.slice(0, 96);
  }
  const readable = extractHtmlReadableText(html, 200);
  const firstLine = readable.split("\n")[0]?.trim();
  if (firstLine) return firstLine.slice(0, 96);
  const stem = String(fallbackName || "Interactive Card")
    .replace(/\.html?$/i, "")
    .replace(/[_-]+/g, " ")
    .trim();
  return stem || "Interactive Card";
}

/**
 * Wraps an Antigravity Generative UI HTML document with theme CSS tokens, optional
 * cached inline Tailwind JS (for offline headless rendering), and tight screenshot padding.
 */
export function wrapAntigravityHtml(
  html,
  { theme = "dark", inlineTailwindJs = "", forIframe = false } = {}
) {
  let doc = String(html || "");
  const isLight = theme === "light";

  if (inlineTailwindJs) {
    const safeTw = inlineTailwindJs.replace(/<\/script>/gi, "<\\/script>");
    doc = doc.replace(TAILWIND_SCRIPT_RE, () => `<script>/* cached tailwindcss */\n${safeTw}</script>`);
  }

  const screenshotCss = forIframe
    ? `html,body{margin:0;padding:0;background:var(--background);overflow-x:clip;}`
    : `html{background:var(--background)!important;margin:0!important;padding:0!important;}
body{background:var(--background)!important;color:var(--foreground)!important;margin:0!important;padding:14px!important;display:flow-root!important;min-height:0!important;box-sizing:border-box!important;}`;

  const styleBlock = `<style data-ag-bridge-theme>${buildAntigravityThemeCss(theme)}\n${screenshotCss}</style>`;

  if (/<head\b[^>]*>/i.test(doc)) {
    doc = doc.replace(/<head\b[^>]*>/i, (m) => `${m}\n${styleBlock}`);
  } else if (/<html\b[^>]*>/i.test(doc)) {
    doc = doc.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head>${styleBlock}</head>`);
  } else {
    doc = `<!DOCTYPE html><html class="${isLight ? "light" : "dark"}"><head><meta charset="utf-8">${styleBlock}</head><body>${doc}</body></html>`;
  }

  // Ensure <html class="light|dark"> for scripts/canvases checking documentElement.classList
  if (/<html\b[^>]*\bclass\s*=/i.test(doc)) {
    doc = doc.replace(/<html\b([^>]*?)\bclass\s*=\s*(["'])([^"']*)\2/i, (_m, pre, q, cls) => {
      const cleaned = cls.replace(/\b(?:light|dark)\b/g, "").trim();
      const next = [cleaned, isLight ? "light" : "dark"].filter(Boolean).join(" ");
      return `<html${pre}class=${q}${next}${q}`;
    });
  } else if (/<html\b/i.test(doc)) {
    doc = doc.replace(/<html\b/i, `<html class="${isLight ? "light" : "dark"}"`);
  }

  return doc;
}

/**
 * Finds a local Chromium-based browser executable for zero-dependency headless PNG rendering.
 * Never installs packages or launches non-browser binaries.
 */
export function findHeadlessBrowser(explicitPath = "") {
  const candidates = [];
  const envOverride = explicitPath || process.env.TELEGRAM_BRIDGE_BROWSER_PATH || "";
  if (envOverride) candidates.push(envOverride);

  if (process.platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Arc.app/Contents/MacOS/Arc"
    );
  } else if (process.platform === "win32") {
    const pf = process.env.PROGRAMFILES || "C:\\Program Files";
    const pf86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    candidates.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/usr/bin/microsoft-edge",
      "/usr/bin/brave-browser"
    );
  }

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }

  // Check Playwright Chromium cache as an optional zero-dep fallback
  try {
    const cacheDirs = [
      path.join(os.homedir(), "Library", "Caches", "ms-playwright"),
      path.join(os.homedir(), ".cache", "ms-playwright"),
    ];
    for (const root of cacheDirs) {
      if (!fs.existsSync(root)) continue;
      const entries = fs.readdirSync(root).filter((e) => e.startsWith("chromium-")).sort().reverse();
      for (const e of entries) {
        const guesses =
          process.platform === "darwin"
            ? [
                path.join(root, e, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
                path.join(root, e, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
              ]
            : [path.join(root, e, "chrome-linux", "chrome")];
        for (const g of guesses) {
          if (fs.existsSync(g)) return g;
        }
      }
    }
  } catch {
    // Ignore cache discovery failures
  }

  return null;
}

/**
 * Caches the official Antigravity allowlisted Tailwind runtime JS on disk once so
 * headless Chromium can render cards 100% offline with zero network egress.
 */
export async function ensureTailwindCache(dataDir = "", { allowFetch = true } = {}) {
  const baseDir = dataDir ? path.join(dataDir, "cache") : path.join(os.tmpdir(), "tg-bridge-cache");
  const cacheFile = path.join(baseDir, "tailwindcss.min.js");

  try {
    if (fs.existsSync(cacheFile)) {
      const stat = fs.statSync(cacheFile);
      if (stat.size > 50_000) {
        return fs.readFileSync(cacheFile, "utf8");
      }
    }
  } catch {
    // Cache read failed; attempt fresh fetch
  }

  if (!allowFetch) return "";

  try {
    const res = await fetch(ANTIGRAVITY_TAILWIND_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "";
    const text = await res.text();
    if (text.length < 50_000) return "";
    fs.mkdirSync(baseDir, { recursive: true, mode: 0o700 });
    const tmp = `${cacheFile}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, text, { mode: 0o600 });
    fs.renameSync(tmp, cacheFile);
    return text;
  } catch {
    return "";
  }
}

async function waitForDevToolsPort(proc, timeoutMs) {
  return new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out waiting for headless browser DevTools endpoint"));
    }, timeoutMs);

    const onData = (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/(?:\[::1\]|127\.0\.0\.1|localhost):(\d+)\/[^\s]+)/);
      if (m) {
        cleanup();
        resolve({ wsUrl: m[1], port: Number(m[2]) });
      }
    };
    const onExit = (code) => {
      cleanup();
      reject(new Error(`Browser exited early (code ${code}): ${stderrBuf.slice(0, 200)}`));
    };
    const cleanup = () => {
      clearTimeout(timer);
      proc.stderr?.off("data", onData);
      proc.off("exit", onExit);
    };

    proc.stderr?.on("data", onData);
    proc.on("exit", onExit);
  });
}

async function renderViaCdp({ browserPath, wrappedHtml, width, deviceScaleFactor, timeoutMs, outPath, tmpProfileDir }) {
  const proc = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-background-networking",
      "--disable-extensions",
      "--disable-sync",
      "--metrics-recording-only",
      "--no-first-run",
      "--mute-audio",
      "--hide-scrollbars",
      "--disable-crash-reporter",
      "--disable-breakpad",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      "--remote-debugging-address=127.0.0.1",
      "--remote-debugging-port=0",
      `--user-data-dir=${tmpProfileDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );

  let ws = null;
  try {
    const { port } = await waitForDevToolsPort(proc, Math.min(8000, timeoutMs));
    let pageTarget = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        const listRes = await fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(3000),
        });
        if (listRes.ok) {
          const targets = await listRes.json();
          pageTarget = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl) || targets[0] || null;
          if (pageTarget?.webSocketDebuggerUrl) break;
        }
      } catch {
        // Browser HTTP DevTools endpoint may still be binding; retry briefly
      }
      await new Promise((r) => setTimeout(r, 80));
    }
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("No page target exposed by headless browser");
    }

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("CDP WebSocket open timeout")), 3000);
      ws.addEventListener("open", () => {
        clearTimeout(t);
        resolve();
      });
      ws.addEventListener("error", (err) => {
        clearTimeout(t);
        reject(new Error(err?.message || "CDP WebSocket error"));
      });
    });

    let nextId = 1;
    const pending = new Map();

    const sendCdp = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify({ id, method, params }));
      });

    ws.addEventListener("message", (ev) => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || "CDP error"));
        else p.resolve(msg.result);
        return;
      }
      // Block EVERY network request (including localhost/file://) to prevent SSRF or exfiltration
      if (msg.method === "Fetch.requestPaused" && msg.params?.requestId) {
        const reqUrl = String(msg.params.request?.url || "");
        if (/^(?:data:|about:|blob:)/i.test(reqUrl)) {
          sendCdp("Fetch.continueRequest", { requestId: msg.params.requestId }).catch(() => {});
        } else {
          sendCdp("Fetch.failRequest", {
            requestId: msg.params.requestId,
            errorReason: "BlockedByClient",
          }).catch(() => {});
        }
      }
    });

    await sendCdp("Page.enable");
    await sendCdp("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await sendCdp("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor,
      mobile: false,
    });

    const tree = await sendCdp("Page.getFrameTree");
    const frameId = tree.frameTree?.frame?.id;
    if (!frameId) throw new Error("Missing main frameId");

    await sendCdp("Page.setDocumentContent", { frameId, html: wrappedHtml });

    // Wait for Tailwind runtime JIT style generation + web fonts + 2 layout frames
    const metricsRes = await sendCdp("Runtime.evaluate", {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready.catch(() => {});
        }
        const start = performance.now();
        while (performance.now() - start < 550) {
          const styles = document.querySelectorAll('style').length;
          if (styles >= 2 && performance.now() - start >= 120) break;
          await new Promise((r) => setTimeout(r, 35));
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const body = document.body;
        const rect = body.getBoundingClientRect();
        let maxBottom = Math.ceil(rect.height);
        for (const child of body.children) {
          const cr = child.getBoundingClientRect();
          if (cr.bottom > maxBottom) maxBottom = Math.ceil(cr.bottom + 14);
        }
        const h = Math.max(80, Math.min(2400, Math.max(maxBottom, Math.ceil(body.scrollHeight))));
        const w = Math.max(${width}, Math.min(860, Math.ceil(body.scrollWidth)));
        return { width: w, height: h };
      })()`,
    });

    const measured = metricsRes?.result?.value || { width, height: 420 };
    const finalWidth = Number(measured.width) || width;
    const finalHeight = Number(measured.height) || 420;

    await sendCdp("Emulation.setDeviceMetricsOverride", {
      width: finalWidth,
      height: finalHeight,
      deviceScaleFactor,
      mobile: false,
    });

    const shot = await sendCdp("Page.captureScreenshot", {
      format: "png",
      clip: { x: 0, y: 0, width: finalWidth, height: finalHeight, scale: 1 },
      captureBeyondViewport: true,
    });

    if (!shot?.data) throw new Error("Empty screenshot buffer from CDP");
    const pngBuf = Buffer.from(shot.data, "base64");
    fs.writeFileSync(outPath, pngBuf, { mode: 0o600 });
    return {
      ok: true,
      path: outPath,
      width: finalWidth * deviceScaleFactor,
      height: finalHeight * deviceScaleFactor,
      bytes: pngBuf.length,
      renderer: "cdp",
    };
  } finally {
    try {
      ws?.close();
    } catch {}
    try {
      proc.kill("SIGKILL");
    } catch {}
  }
}

async function renderViaCliFallback({ browserPath, wrappedHtml, width, deviceScaleFactor, timeoutMs, outPath, tmpProfileDir }) {
  const htmlPath = path.join(tmpProfileDir, "card.html");
  fs.writeFileSync(htmlPath, wrappedHtml, { mode: 0o600 });

  try {
    await execFileAsync(
      browserPath,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--disable-background-networking",
        "--disable-extensions",
        "--no-first-run",
        "--disable-crash-reporter",
        "--disable-breakpad",
        "--hide-scrollbars",
        "--host-resolver-rules=MAP * ~NOTFOUND",
        `--user-data-dir=${tmpProfileDir}`,
        `--window-size=${width},520`,
        `--force-device-scale-factor=${deviceScaleFactor}`,
        "--virtual-time-budget=2000",
        `--screenshot=${outPath}`,
        `file://${htmlPath}`,
      ],
      { timeout: timeoutMs }
    );
  } catch (err) {
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 100) {
      throw err;
    }
  }

  if (!fs.existsSync(outPath)) {
    throw new Error("Headless CLI did not write PNG output");
  }
  const stat = fs.statSync(outPath);
  if (stat.size < 100) {
    throw new Error("Headless CLI produced empty PNG");
  }
  return {
    ok: true,
    path: outPath,
    width: width * deviceScaleFactor,
    height: 520 * deviceScaleFactor,
    bytes: stat.size,
    renderer: "cli",
  };
}

/**
 * Renders an Antigravity Generative UI HTML card to a tightly-cropped 2x Retina PNG
 * using a locally installed Chromium browser with zero npm dependencies and strict
 * network isolation. Always fails gracefully with `{ ok: false, error }` so hooks
 * can fall back to readable text + Mini App.
 */
export async function renderHtmlToPng(
  html,
  {
    theme = "dark",
    width = 720,
    deviceScaleFactor = 2,
    dataDir = "",
    timeoutMs = 12_000,
    browserPath = "",
    allowTailwindFetch = true,
  } = {}
) {
  const browser = findHeadlessBrowser(browserPath);
  if (!browser) {
    return { ok: false, error: "No local Chromium/Chrome/Edge browser found for PNG rendering." };
  }

  const needsTailwind = TAILWIND_SCRIPT_RE.test(String(html || ""));
  TAILWIND_SCRIPT_RE.lastIndex = 0;

  let inlineTailwindJs = "";
  if (needsTailwind) {
    inlineTailwindJs = await ensureTailwindCache(dataDir, { allowFetch: allowTailwindFetch });
  }

  const wrappedHtml = wrapAntigravityHtml(html, { theme, inlineTailwindJs, forIframe: false });
  const runId = crypto.randomBytes(6).toString("hex");
  const cdpProfileDir = path.join(os.tmpdir(), `tg-embed-cdp-${runId}`);
  const cliProfileDir = path.join(os.tmpdir(), `tg-embed-cli-${runId}`);
  const outPath = path.join(os.tmpdir(), `tg-embed-${runId}.png`);
  fs.mkdirSync(cdpProfileDir, { recursive: true, mode: 0o700 });

  try {
    if (typeof WebSocket === "function") {
      try {
        return await renderViaCdp({
          browserPath: browser,
          wrappedHtml,
          width,
          deviceScaleFactor,
          timeoutMs,
          outPath,
          tmpProfileDir: cdpProfileDir,
        });
      } catch {
        // Fall back to headless CLI screenshot with an isolated profile dir (avoids SingletonLock)
      }
    }
    fs.mkdirSync(cliProfileDir, { recursive: true, mode: 0o700 });
    return await renderViaCliFallback({
      browserPath: browser,
      wrappedHtml,
      width,
      deviceScaleFactor,
      timeoutMs,
      outPath,
      tmpProfileDir: cliProfileDir,
    });
  } catch (err) {
    fs.rmSync(outPath, { force: true });
    return { ok: false, error: err?.message || String(err) };
  } finally {
    for (const dir of [cdpProfileDir, cliProfileDir]) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 });
      } catch {
        // Best-effort temp profile cleanup (Chromium child helper may still flush on SIGKILL)
      }
    }
  }
}

/**
 * Builds the zero-server `docs/view.html` payload for an interactive HTML artifact.
 */
export function buildEmbedViewerPayload({
  html,
  title = "",
  summary = "",
  fileName = "card.html",
  botUsername = "",
  theme = "dark",
}) {
  return {
    v: 1,
    kind: "html",
    title: title || extractHtmlTitle(html, fileName),
    summary: summary || "Interactive HTML Artifact",
    botUsername,
    data: {
      html: String(html || ""),
      fileName: String(fileName || "card.html"),
      theme: theme === "light" ? "light" : "dark",
    },
  };
}
