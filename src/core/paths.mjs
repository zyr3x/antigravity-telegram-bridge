import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const POINTER_FILE = path.join(os.homedir(), ".gemini", ".telegram-bridge-datadir");
const DEFAULT_DATA_DIR = path.join(
  os.homedir(),
  ".gemini",
  "antigravity",
  "plugin_data",
  "telegram-bridge"
);

function isConcretePath(val) {
  return typeof val === "string" && val.trim().length > 0 && !val.includes("${");
}

function parseArgDataDir(argv = []) {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--data-dir" && i + 1 < argv.length) {
      return argv[i + 1];
    }
    if (arg.startsWith("--data-dir=")) {
      return arg.slice("--data-dir=".length);
    }
  }
  return null;
}

function readPointerDir() {
  try {
    const raw = fs.readFileSync(POINTER_FILE, "utf8").trim();
    if (isConcretePath(raw)) return raw;
  } catch {
    // ignore missing pointer
  }
  return null;
}

function writePointerDir(dirPath) {
  try {
    fs.mkdirSync(path.dirname(POINTER_FILE), { recursive: true });
    const tmp = `${POINTER_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, dirPath + "\n", { mode: 0o600 });
    fs.renameSync(tmp, POINTER_FILE);
  } catch {
    // non-fatal (e.g. strict sandbox)
  }
}

/**
 * Resolves a single canonical data directory shared by MCP Server, Sidecar, Hooks, and CLI.
 * Priority:
 *  1. TG_BRIDGE_DATA_DIR env var (explicit override / tests)
 *  2. --data-dir CLI argument (when expanded, not literal "${PLUGIN_DATA}")
 *  3. PLUGIN_DATA env var (set by Antigravity for MCP servers and hooks)
 *  4. Shared pointer written by MCP/Hooks (~/.gemini/.telegram-bridge-datadir)
 *  5. Default (~/.gemini/antigravity/plugin_data/telegram-bridge)
 */
export function resolveDataDir(argv = process.argv.slice(2), options = {}) {
  const { recordPointer = false } = options;

  let chosen = null;
  let fromPluginData = false;

  if (isConcretePath(process.env.TG_BRIDGE_DATA_DIR)) {
    chosen = path.resolve(process.env.TG_BRIDGE_DATA_DIR);
  } else {
    const cliDir = parseArgDataDir(argv);
    if (isConcretePath(cliDir)) {
      chosen = path.resolve(cliDir);
      fromPluginData = true;
    } else if (isConcretePath(process.env.PLUGIN_DATA)) {
      chosen = path.resolve(process.env.PLUGIN_DATA);
      fromPluginData = true;
    } else {
      const pointerDir = readPointerDir();
      chosen = pointerDir ? path.resolve(pointerDir) : DEFAULT_DATA_DIR;
    }
  }

  fs.mkdirSync(chosen, { recursive: true, mode: 0o700 });

  if (recordPointer && fromPluginData && !process.env.TG_BRIDGE_DATA_DIR) {
    writePointerDir(chosen);
  }

  return chosen;
}

export function getDataPaths(dataDir) {
  return {
    dataDir,
    configPath: path.join(dataDir, "config.json"),
    statePath: path.join(dataDir, "state.json"),
    eventsPath: path.join(dataDir, "events.jsonl"),
    lockPath: path.join(dataDir, "poller.lock.json"),
    uploadsDir: path.join(dataDir, "uploads"),
  };
}
