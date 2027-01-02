#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
} from "@modelcontextprotocol/ext-apps/server";
import { resolveDataDir } from "./core/paths.mjs";
import { createSnapshotController } from "./mcp/snapshot.mjs";
import { registerModelTools } from "./mcp/tools.mjs";
import { registerUiActions } from "./mcp/ui-actions.mjs";
import { DASHBOARD_HTML, STATUS_CARD_HTML } from "./ui/generated-html.mjs";

export { isBlockedMediaPath } from "./core/security.mjs";

const SERVER_VERSION = "2.6.0";
const DASHBOARD_URI = "ui://telegram-bridge/dashboard.html";
const CARD_URI = "ui://telegram-bridge/status-card.html";

function loadHtml(envOverrideKey, fallbackHtml) {
  const overridePath = process.env[envOverrideKey];
  if (overridePath && fs.existsSync(overridePath)) {
    try {
      return fs.readFileSync(overridePath, "utf8");
    } catch {
      // fall through
    }
  }
  return fallbackHtml;
}

export function createMcpServer(dataDir = resolveDataDir(process.argv.slice(2), { recordPointer: true })) {
  const snapshotController = createSnapshotController({ dataDir, version: SERVER_VERSION });

  const server = new McpServer({
    name: "telegram-bridge",
    version: SERVER_VERSION,
  });

  // ---------------------------------------------------------------------------
  // UI Resources (MCP Apps)
  // ---------------------------------------------------------------------------

  registerAppResource(
    server,
    "Telegram Bridge Dashboard",
    DASHBOARD_URI,
    {
      description: "Interactive setup wizard, multi-chat & forum topic router, capture inbox, hook controls, and live event feed.",
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async () => ({
      contents: [
        {
          uri: DASHBOARD_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadHtml("TG_BRIDGE_DEV_DASHBOARD_HTML", DASHBOARD_HTML),
          _meta: {
            ui: { prefersBorder: false },
          },
        },
      ],
    })
  );

  registerAppResource(
    server,
    "Telegram Delivery Card",
    CARD_URI,
    {
      description: "Compact inline status card for sent Telegram notifications and interactive decision prompts.",
      _meta: {
        ui: { prefersBorder: false },
        "com.google.antigravity/ui": { scrollable: false },
      },
    },
    async () => ({
      contents: [
        {
          uri: CARD_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadHtml("TG_BRIDGE_DEV_CARD_HTML", STATUS_CARD_HTML),
          _meta: {
            ui: { prefersBorder: false },
            "com.google.antigravity/ui": { scrollable: false },
          },
        },
      ],
    })
  );

  const ctx = {
    dataDir,
    dashboardUri: DASHBOARD_URI,
    cardUri: CARD_URI,
    ...snapshotController,
  };

  registerModelTools(server, ctx);
  registerUiActions(server, ctx);

  return { server, ctx, dataDir };
}

export async function main(argv = process.argv.slice(2)) {
  const dataDir = resolveDataDir(argv, { recordPointer: true });
  const { server } = createMcpServer(dataDir);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

if (isDirectExecution()) {
  main().catch((err) => {
    process.stderr.write(`telegram-bridge mcp-server fatal: ${err?.stack || err}\n`);
    process.exit(1);
  });
}
