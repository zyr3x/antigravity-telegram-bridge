// Shared DOM helpers, model option fallbacks, and snapshot utilities for Dashboard UI.
// Safe textContent-only DOM construction — zero unsanitized HTML injection.

export const FALLBACK_MODEL_OPTIONS = [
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
  { value: "gemini-helium-medium", label: "Gemini Helium (Medium)" },
  { value: "gemini-4-hydrogen-high", label: "Gemini Hydrogen (High)" },
  { value: "gemini-4-hydrogen-medium", label: "Gemini Hydrogen (Medium)" },
  { value: "gemini-4-hydrogen-low", label: "Gemini Hydrogen (Low)" },
];

export function getModelOptions(snapshot, currentVal = "inherit") {
  const base =
    Array.isArray(snapshot?.availableModels) && snapshot.availableModels.length > 1
      ? snapshot.availableModels
      : FALLBACK_MODEL_OPTIONS;
  if (currentVal && !base.some((m) => m.value === currentVal)) {
    return [...base, { value: currentVal, label: currentVal }];
  }
  return base;
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden") {
      node[k] = Boolean(v);
    } else if (k === "value") {
      node.value = String(v);
    } else {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

let toastTimer = null;

export function showToast(message, kind = "ok") {
  const bar = document.getElementById("toast-bar");
  if (!bar) return;
  bar.className = `toast ${kind}`;
  bar.textContent = message;
  bar.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    bar.hidden = true;
  }, 4200);
}

export function relTime(iso) {
  if (!iso) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function computeSnapshotSig(snap) {
  if (!snap) return "";
  return JSON.stringify({
    configured: snap.configured,
    daemon: snap.daemon?.status,
    pollerAlive: snap.daemon?.pollerAlive,
    pairing: snap.pairing?.code || null,
    routes: snap.config?.routes,
    eventsCfg: snap.config?.events,
    enabled: snap.config?.enabled,
    pollingPaused: snap.config?.pollingPaused,
    admins: snap.config?.admins?.length,
    inboxTop: snap.inbox?.[0]?.id || null,
    inboxLen: snap.inbox?.length || 0,
    evTop: snap.events?.[0]?.id || null,
    modelsLen: snap.availableModels?.length || 0,
    stats: snap.stats,
  });
}

export function isUserEditing() {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
