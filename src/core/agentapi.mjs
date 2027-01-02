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

export function resolveAgentApiInvocation() {
  const exe = process.env.ANTIGRAVITY_AGENTAPI_EXE;
  if (exe && fs.existsSync(exe)) {
    // Per Antigravity sidecar_sdk: ANTIGRAVITY_AGENTAPI_EXE points to the `language_server`
    // binary, which requires `'agentapi'` as its first positional subcommand unless `exe`
    // already points directly to an `agentapi` wrapper script/shim.
    const base = path.basename(exe).toLowerCase();
    const isShim = /^agentapi(\.exe|\.bat|\.cmd|\.sh)?$/.test(base);
    return { file: exe, prefixArgs: isShim ? [] : ["agentapi"] };
  }

  const candidates = [
    path.join(os.homedir(), ".gemini", "antigravity", "bin", "agentapi"),
    path.join(os.homedir(), ".gemini", "antigravity", "bin", "agentapi.exe"),
    "agentapi",
  ];
  for (const c of candidates) {
    if (c === "agentapi" || fs.existsSync(c)) {
      return { file: c, prefixArgs: [] };
    }
  }
  return null;
}

export function resolveAgentApiBin() {
  return resolveAgentApiInvocation()?.file || null;
}

export function cleanAgentApiError(raw) {
  return String(raw || "")
    .split(/\r?\n/)
    .filter((line) => !/^ERROR:\s*logging before google\.Init:/i.test(line.trim()))
    .join("\n")
    .trim();
}

async function runAgentApi(subArgs, { stripProjectEnv = false, projectId = null } = {}) {
  const inv = resolveAgentApiInvocation();
  if (!inv) {
    return {
      ok: false,
      error: "agentapi binary not found — sidecar must run inside Antigravity App to push messages into conversations.",
    };
  }
  const env = { ...process.env };
  if (projectId) {
    env.ANTIGRAVITY_PROJECT_ID = String(projectId);
  } else if (stripProjectEnv) {
    delete env.ANTIGRAVITY_PROJECT_ID;
  }
  try {
    const { stdout, stderr } = await execFileAsync(inv.file, [...inv.prefixArgs, ...subArgs], {
      timeout: 20_000,
      env,
    });
    const outTrim = String(stdout || "").trim();
    if (outTrim.startsWith("{")) {
      try {
        const parsed = JSON.parse(outTrim);
        if (parsed && typeof parsed.error === "string" && parsed.error.trim()) {
          return { ok: false, error: cleanAgentApiError(parsed.error), data: parsed };
        }
        return { ok: true, data: parsed, stdout: outTrim, stderr };
      } catch {
        // non-JSON stdout
      }
    }
    return { ok: true, data: null, stdout: outTrim, stderr };
  } catch (err) {
    const combinedErr = cleanAgentApiError(err?.stderr || err?.stdout || err?.message || String(err));
    return { ok: false, error: combinedErr || "agentapi invocation failed" };
  }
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

export async function listAntigravityConversations({
  pageSize = 25,
  maxPages = 1,
  includeArchived = false,
  projectId = "",
} = {}) {
  const safePageSize = Math.max(1, Math.min(100, Number(pageSize) || 25));
  const safeMaxPages = Math.max(1, Math.min(10, Number(maxPages) || 1));
  const all = [];
  let pageToken = "";

  for (let page = 0; page < safeMaxPages; page++) {
    const body = { pageSize: safePageSize, includeArchived: Boolean(includeArchived) };
    if (projectId) body.projectId = String(projectId);
    if (pageToken) body.pageToken = pageToken;
    const res = await callConversationService("ListConversations", body);
    if (!res.ok) break;
    const items = Array.isArray(res.data?.conversations) ? res.data.conversations : [];
    for (const c of items) {
      all.push({
        id: c.id,
        title: c.annotations?.title || c.state?.summary || `Conversation ${String(c.id).slice(0, 8)}`,
        runState: c.state?.runState || "RUN_STATE_IDLE",
        updateTime: c.state?.updateTime || c.metadata?.createTime || null,
        projectId: c.metadata?.projectId || null,
        archived: Boolean(c.annotations?.archived),
        tags: [...new Set([...(c.metadata?.tags || []), ...(c.annotations?.tags || [])])],
      });
    }
    pageToken = typeof res.data?.nextPageToken === "string" ? res.data.nextPageToken : "";
    if (!pageToken || items.length === 0) break;
  }

  return all;
}

export async function createAntigravityConversation({ prompt, title = "", model = "inherit", projectId = null }) {
  const safeModel = sanitizeModel(model);
  const explicitProjectId = projectId ? String(projectId).trim() : null;

  // Helper for ConversationService/CreateConversation (explicitly supports projectId per API contract)
  const tryConversationService = async () => {
    const reqBody = {
      tags: ["telegram-bridge"],
      prompt: [{ text: prompt }],
    };
    if (title) reqBody.title = title;
    if (safeModel !== "inherit") reqBody.model = safeModel;
    if (explicitProjectId) reqBody.projectId = explicitProjectId;

    let res = await callConversationService("CreateConversation", reqBody);
    if (!res.ok && reqBody.projectId && /project .*not[_ ]found|HTTP 404/i.test(String(res.error || ""))) {
      delete reqBody.projectId;
      res = await callConversationService("CreateConversation", reqBody);
    }
    if (!res.ok) return res;
    return {
      ok: true,
      via: "conversation-service",
      conversationId: res.data?.conversation?.id || null,
    };
  };

  // When a specific projectId is explicitly requested and ConversationService is available,
  // use CreateConversation first because it natively accepts projectId regardless of sidecar startup project.
  if (explicitProjectId && hasConversationServiceEnv()) {
    const csRes = await tryConversationService();
    if (csRes.ok && csRes.conversationId) return csRes;
  }

  // 1. Prefer agentapi CLI in sidecar contexts (with explicit projectId override when chosen)
  if (resolveAgentApiInvocation()) {
    const args = ["new-conversation"];
    if (safeModel !== "inherit") args.push(`--model=${safeModel}`);
    if (title) args.push(`--title=${String(title).replace(/[\r\n]/g, " ").slice(0, 100)}`);
    args.push("--", String(prompt));

    let res = await runAgentApi(args, { projectId: explicitProjectId });
    // If sidecar's startup or chosen ANTIGRAVITY_PROJECT_ID was deleted by the user, retry without stale projectId
    if (!res.ok && /project .*not[_ ]found/i.test(String(res.error || ""))) {
      res = await runAgentApi(args, { stripProjectEnv: true });
    }
    if (res.ok) {
      const jsonId =
        res.data?.response?.newConversation?.conversationId ||
        res.data?.response?.newConversation?.id ||
        res.data?.conversationId ||
        null;
      const match = jsonId || `${res.stdout}\n${res.stderr || ""}`.match(UUID_RE)?.[0] || null;
      return {
        ok: true,
        via: "agentapi",
        conversationId: match,
        raw: res.stdout,
      };
    }
    if (!hasConversationServiceEnv()) {
      return { ok: false, error: res.error };
    }
  }

  // 2. Fallback: ConversationService HTTP API
  return tryConversationService();
}

export async function sendToAntigravityConversation({ conversationId, content, model = "inherit", asUser = true }) {
  if (!SAFE_CONV_ID_RE.test(String(conversationId || ""))) {
    return { ok: false, error: "Invalid conversationId format." };
  }
  const safeModel = sanitizeModel(model);

  const args = ["send-message"];
  if (asUser) {
    args.push("--as-user");
    if (safeModel !== "inherit") {
      args.push(`--model=${safeModel}`);
    }
  }
  args.push("--", String(conversationId), String(content));

  const first = await runAgentApi(args);
  if (first.ok) {
    return { ok: true, via: "agentapi", raw: first.stdout };
  }

  // If --as-user isn't permitted (e.g. non-sidecar caller or cross-project desktop conversation),
  // retry automatically as a standard agentapi message (same as sidecar_sdk SidecarApp.sendMessage).
  if (asUser && !/not[_ ]found|deleted/i.test(String(first.error || ""))) {
    const retry = await runAgentApi(["send-message", "--", String(conversationId), String(content)]);
    if (retry.ok) {
      return { ok: true, via: "agentapi-agent", raw: retry.stdout };
    }
    return { ok: false, error: retry.error };
  }

  return { ok: false, error: first.error };
}

export function getAgentApiDiagnostics() {
  const bin = resolveAgentApiBin();
  return {
    agentApiAvailable: Boolean(bin),
    agentApiPath: bin,
    conversationServiceAvailable: hasConversationServiceEnv(),
  };
}
