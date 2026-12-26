import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SAFE_CONV_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;
const SAFE_MODEL_RE = /^[a-zA-Z0-9._-]{2,64}$/;

export const DEFAULT_ANTIGRAVITY_MODELS = [
  { value: "inherit", label: "Auto (App Default)" },
  { value: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)" },
  { value: "gemini-pro-orchestrator", label: "Orchestrator (Carbon)" },
  { value: "gemini-4-neon-high", label: "Gemini Neon (High)" },
  { value: "gemini-4-neon-xhigh", label: "Gemini Neon (XHigh)" },
  { value: "gemini-4-neon-medium", label: "Gemini Neon (Medium)" },
  { value: "gemini-4-neon-low", label: "Gemini Neon (Low)" },
  { value: "gemini-4-carbon-high", label: "Gemini Carbon (High)" },
  { value: "gemini-4-carbon-medium", label: "Gemini Carbon (Medium)" },
  { value: "gemini-4-carbon-low", label: "Gemini Carbon (Low)" },
  { value: "gemini-helium-high", label: "Gemini Helium (High)" },
  { value: "gemini-helium-xhigh", label: "Gemini Helium (XHigh)" },
  { value: "gemini-helium-medium", label: "Gemini Helium (Medium)" },
  { value: "gemini-helium-low", label: "Gemini Helium (Low)" },
  { value: "gemini-4-hydrogen-high", label: "Gemini Hydrogen (High)" },
  { value: "gemini-4-hydrogen-xhigh", label: "Gemini Hydrogen (XHigh)" },
  { value: "gemini-4-hydrogen-medium", label: "Gemini Hydrogen (Medium)" },
  { value: "gemini-4-hydrogen-low", label: "Gemini Hydrogen (Low)" },
];

export function parseAgyModelsOutput(rawOutput) {
  const results = [];
  const seen = new Set();
  // Strip ANSI escape codes & carriage-return spinner frames
  const cleaned = String(rawOutput || "").replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "");
  for (const rawLine of cleaned.split(/\r?\n/)) {
    // Spinner frames sit before \r on the first line — take the segment after the last \r
    const line = rawLine.split("\r").pop().trim();
    if (!line || line.startsWith("Fetching") || line.startsWith("Usage:")) continue;
    const match = line.match(/^([a-z0-9][a-z0-9._-]{2,63})\s{2,}(.+)$/i);
    if (!match) continue;
    const value = match[1].trim();
    const label = match[2].trim();
    if (SAFE_MODEL_RE.test(value) && label && !seen.has(value)) {
      seen.add(value);
      results.push({ value, label });
    }
  }
  if (results.length === 0) return null;
  return [{ value: "inherit", label: "Auto (App Default)" }, ...results];
}

export async function discoverAvailableModels() {
  const candidates = [
    path.join(os.homedir(), ".local", "bin", "agy"),
    "agy",
  ];
  for (const bin of candidates) {
    if (bin !== "agy" && !fs.existsSync(bin)) continue;
    try {
      const { stdout, stderr } = await execFileAsync(bin, ["models"], {
        timeout: 12_000,
        env: process.env,
      });
      const parsed = parseAgyModelsOutput(`${stdout}\n${stderr}`);
      if (parsed && parsed.length > 1) return parsed;
    } catch {
      // fall through
    }
  }
  return null;
}

function sanitizeModel(model) {
  if (!model || model === "inherit") return "inherit";
  const m = String(model).trim();
  return SAFE_MODEL_RE.test(m) ? m : "inherit";
}

export function resolveAgentApiBin() {
  const candidates = [
    process.env.ANTIGRAVITY_AGENTAPI_EXE,
    path.join(os.homedir(), ".gemini", "antigravity", "bin", "agentapi"),
    path.join(os.homedir(), ".gemini", "antigravity", "bin", "agentapi.exe"),
    "agentapi",
  ].filter(Boolean);

  for (const c of candidates) {
    if (c === "agentapi") return c;
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function hasConversationServiceEnv() {
  return Boolean(process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN);
}

async function callConversationService(method, body = {}) {
  if (!hasConversationServiceEnv()) {
    return { ok: false, error: "ConversationService env not set" };
  }
  const url = `http://${process.env.ANTIGRAVITY_LS_ADDRESS}/product.v1.ConversationService/${method}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-antigravity-csrf-token": process.env.ANTIGRAVITY_CSRF_TOKEN,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}: ${await res.text()}` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export async function listAntigravityConversations({ pageSize = 25 } = {}) {
  const res = await callConversationService("ListConversations", {
    pageSize,
    includeArchived: false,
  });
  if (!res.ok) return [];
  const items = Array.isArray(res.data?.conversations) ? res.data.conversations : [];
  return items.map((c) => ({
    id: c.id,
    title: c.annotations?.title || c.state?.summary || `Conversation ${String(c.id).slice(0, 8)}`,
    runState: c.state?.runState || "RUN_STATE_IDLE",
    updateTime: c.state?.updateTime || c.metadata?.createTime || null,
    projectId: c.metadata?.projectId || null,
    tags: [...new Set([...(c.metadata?.tags || []), ...(c.annotations?.tags || [])])],
  }));
}

export async function createAntigravityConversation({ prompt, title = "", model = "inherit", projectId = null }) {
  const safeModel = sanitizeModel(model);
  // 1. Prefer agentapi CLI in sidecar contexts (automatically scoped to Antigravity sidecar project)
  const bin = resolveAgentApiBin();
  if (bin) {
    const args = ["new-conversation"];
    if (safeModel !== "inherit") args.push(`--model=${safeModel}`);
    if (title) args.push(`--title=${String(title).replace(/[\r\n]/g, " ").slice(0, 100)}`);
    args.push("--", String(prompt));
    try {
      const { stdout, stderr } = await execFileAsync(bin, args, {
        timeout: 20_000,
        env: process.env,
      });
      const combined = `${stdout}\n${stderr}`;
      const match = combined.match(UUID_RE);
      return {
        ok: true,
        via: "agentapi",
        conversationId: match ? match[0] : null,
        raw: combined.trim(),
      };
    } catch (err) {
      // Fall through to ConversationService if available
      if (!hasConversationServiceEnv()) {
        return { ok: false, error: err?.stderr || err?.message || String(err) };
      }
    }
  }

  // 2. Fallback: ConversationService HTTP API
  const reqBody = {
    tags: ["telegram-bridge"],
    prompt: [{ text: prompt }],
  };
  if (title) reqBody.title = title;
  if (model && model !== "inherit") reqBody.model = model;
  if (projectId || process.env.ANTIGRAVITY_PROJECT_ID) {
    reqBody.projectId = projectId || process.env.ANTIGRAVITY_PROJECT_ID;
  }

  const res = await callConversationService("CreateConversation", reqBody);
  if (!res.ok) return res;
  return {
    ok: true,
    via: "conversation-service",
    conversationId: res.data?.conversation?.id || null,
  };
}

export async function sendToAntigravityConversation({ conversationId, content, model = "inherit", asUser = true }) {
  if (!SAFE_CONV_ID_RE.test(String(conversationId || ""))) {
    return { ok: false, error: "Invalid conversationId format." };
  }
  const safeModel = sanitizeModel(model);
  const bin = resolveAgentApiBin();
  if (!bin) {
    return {
      ok: false,
      error: "agentapi binary not found — sidecar must run inside Antigravity App to push messages into conversations.",
    };
  }

  const args = ["send-message"];
  if (asUser) {
    args.push("--as-user");
    if (safeModel !== "inherit") {
      args.push(`--model=${safeModel}`);
    }
  }
  args.push("--", String(conversationId), String(content));

  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      timeout: 20_000,
      env: process.env,
    });
    return { ok: true, via: "agentapi", raw: `${stdout}${stderr}`.trim() };
  } catch (err) {
    // If --as-user isn't permitted (non-sidecar process), retry without --as-user
    if (asUser && /as-user|sidecar|permission/i.test(String(err?.stderr || err?.message))) {
      try {
        const retryArgs = ["send-message", "--", String(conversationId), String(content)];
        const { stdout, stderr } = await execFileAsync(bin, retryArgs, {
          timeout: 20_000,
          env: process.env,
        });
        return { ok: true, via: "agentapi-agent", raw: `${stdout}${stderr}`.trim() };
      } catch (err2) {
        return { ok: false, error: err2?.stderr || err2?.message || String(err2) };
      }
    }
    return { ok: false, error: err?.stderr || err?.message || String(err) };
  }
}

export function getAgentApiDiagnostics() {
  const bin = resolveAgentApiBin();
  return {
    agentApiAvailable: Boolean(bin),
    agentApiPath: bin,
    conversationServiceAvailable: hasConversationServiceEnv(),
  };
}
