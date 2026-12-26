#!/usr/bin/env node
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { resolveDataDir } from "./core/paths.mjs";
import { processTelegramUpdate } from "./core/router.mjs";
import {
  acquirePollerLock,
  appendEvent,
  loadConfig,
  loadState,
  releasePollerLock,
  updateState,
} from "./core/store.mjs";
import { getUpdates } from "./core/telegram-api.mjs";

const SELF_PATH = fileURLToPath(import.meta.url);
const INITIAL_MTIME_MS = (() => {
  try {
    return fs.statSync(SELF_PATH).mtimeMs;
  } catch {
    return 0;
  }
})();

const dataDir = resolveDataDir(process.argv.slice(2));
const OWNER = "sidecar";

let shuttingDown = false;
let activeAbort = null;

function hasBundleUpdatedOnDisk() {
  if (!INITIAL_MTIME_MS) return false;
  try {
    return fs.statSync(SELF_PATH).mtimeMs > INITIAL_MTIME_MS + 50;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function updateDaemonStatus(status, lastError = null) {
  updateState(dataDir, (s) => {
    s.daemon = {
      pid: process.pid,
      owner: OWNER,
      startedAt: s.daemon?.pid === process.pid ? s.daemon.startedAt : new Date().toISOString(),
      lastHeartbeat: new Date().toISOString(),
      status,
      lastError,
    };
    return s;
  });
}

async function runLoop() {
  updateDaemonStatus("idle");

  let backoffMs = 2000;

  while (!shuttingDown) {
    // Auto-reload when plugin bundle is rebuilt or updated on disk (supervisor restart_policy: "always")
    if (hasBundleUpdatedOnDisk()) {
      releasePollerLock(dataDir);
      process.exit(0);
    }

    const config = loadConfig(dataDir);
    const state = loadState(dataDir);
    const hasPairing = Boolean(state.pairing && Date.now() < Date.parse(state.pairing.expiresAt || 0));

    // Sleep quietly at 0 CPU / 0 network until token is configured (and either admins exist or pairing is active)
    if (!config.botToken || !config.enabled || config.pollingPaused || (config.admins.length === 0 && !hasPairing)) {
      const nextStatus = !config.botToken
        ? "unconfigured"
        : config.pollingPaused || !config.enabled
          ? "paused"
          : "awaiting_pairing";
      updateDaemonStatus(nextStatus);
      releasePollerLock(dataDir);
      await sleep(2000);
      continue;
    }

    // Acquire single-poller lease so no two processes call getUpdates simultaneously
    if (!acquirePollerLock(dataDir, OWNER)) {
      updateDaemonStatus("standby");
      await sleep(3000);
      continue;
    }

    updateDaemonStatus("running");

    // Shorter timeout during active pairing for snappy UX; 25s long-poll in normal mode
    const pollTimeout = hasPairing ? 5 : 25;
    activeAbort = new AbortController();

    const res = await getUpdates(config.botToken, {
      offset: state.offset || 0,
      timeout: pollTimeout,
      signal: activeAbort.signal,
    });
    activeAbort = null;

    if (shuttingDown) break;

    if (!res.ok) {
      if (res.aborted) continue;
      const errMsg = res.error || "getUpdates failed";
      updateDaemonStatus("error", errMsg);
      // 409 Conflict: another poller (e.g. webhook or external bot instance) active — back off cleanly
      if (res.errorCode === 409) {
        appendEvent(dataDir, {
          kind: "poller_conflict",
          direction: "sys",
          summary: "Telegram 409 Conflict: another bot consumer or webhook is active.",
          tokens: 0,
        });
        await sleep(Math.min(backoffMs * 2, 30_000));
      } else {
        await sleep(backoffMs);
      }
      backoffMs = Math.min(backoffMs * 2, 30_000);
      continue;
    }

    backoffMs = 2000;
    const updates = Array.isArray(res.result) ? [...res.result] : [];
    if (updates.length === 0) continue;

    // Advance offset immediately BEFORE processing so a crash never replays duplicates
    let nextOffset = Math.max(...updates.map((u) => u.update_id)) + 1;
    updateState(dataDir, (s) => {
      s.offset = Math.max(s.offset || 0, nextOffset);
      return s;
    });

    // If trailing update is part of a Telegram media album (media_group_id), briefly wait 350ms
    // to pull remaining sibling photos/files so an album becomes ONE combined agent turn!
    const lastMsg = updates[updates.length - 1]?.message;
    if (lastMsg?.media_group_id && !shuttingDown) {
      await sleep(350);
      const extra = await getUpdates(config.botToken, { offset: nextOffset, timeout: 0 }).catch(() => null);
      if (extra?.ok && Array.isArray(extra.result) && extra.result.length > 0) {
        updates.push(...extra.result);
        nextOffset = Math.max(...updates.map((u) => u.update_id)) + 1;
        updateState(dataDir, (s) => {
          s.offset = Math.max(s.offset || 0, nextOffset);
          return s;
        });
      }
    }

    // Coalesce consecutive album messages sharing (chat.id, media_group_id)
    const coalesced = [];
    for (const u of updates) {
      const m = u.message;
      const prev = coalesced[coalesced.length - 1];
      if (
        m?.media_group_id &&
        prev?.message?.media_group_id === m.media_group_id &&
        prev?.message?.chat?.id === m.chat?.id
      ) {
        prev._albumMessages = prev._albumMessages || [prev.message];
        prev._albumMessages.push(m);
      } else {
        coalesced.push(u);
      }
    }

    for (const update of coalesced) {
      if (shuttingDown) break;
      try {
        await processTelegramUpdate(dataDir, update);
      } catch (err) {
        appendEvent(dataDir, {
          kind: "update_error",
          direction: "sys",
          summary: String(err?.message || err).slice(0, 180),
          tokens: 0,
        });
      }
    }
  }

  releasePollerLock(dataDir);
  updateDaemonStatus("stopped");
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  activeAbort?.abort();
  releasePollerLock(dataDir);
  setTimeout(() => process.exit(0), 200);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

runLoop().catch((err) => {
  try {
    updateDaemonStatus("error", String(err?.message || err));
  } catch {
    // ignore
  }
  releasePollerLock(dataDir);
  process.exit(1);
});
