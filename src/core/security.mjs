import os from "node:os";
import path from "node:path";

const BLOCKED_BASENAMES = new Set([
  ".env",
  ".netrc",
  ".npmrc",
  ".pypirc",
  "id_rsa",
  "id_ed25519",
  "credentials.json",
]);

const BLOCKED_EXTENSION_RE = /\.(pem|key|p12|pfx)$/i;

/**
 * Blocks accidental or prompt-injected exfiltration of sensitive credentials/keys via telegram_send(mediaPath).
 */
export function isBlockedMediaPath(filePath, pluginDataDir = "") {
  const resolved = path.resolve(String(filePath || ""));
  const home = os.homedir();
  const base = path.basename(resolved).toLowerCase();

  if (pluginDataDir && String(pluginDataDir).trim()) {
    const normDataDir = path.resolve(String(pluginDataDir));
    const dataPrefix = normDataDir.endsWith(path.sep) ? normDataDir : normDataDir + path.sep;
    if (resolved.startsWith(dataPrefix) && base === "config.json") {
      return "Refusing to send Telegram Bridge config.json (contains bot token).";
    }
  }

  const blockedPrefixes = [
    path.join(home, ".ssh"),
    path.join(home, ".aws"),
    path.join(home, ".gnupg"),
    path.join(home, ".kube"),
    path.join(home, ".gemini", "config", "config.json"),
  ];
  for (const prefix of blockedPrefixes) {
    const norm = path.resolve(prefix);
    if (resolved === norm || resolved.startsWith(norm + path.sep)) {
      return `Refusing to send sensitive credential path (${path.basename(norm)}).`;
    }
  }

  if (BLOCKED_BASENAMES.has(base) || base.startsWith(".env.") || BLOCKED_EXTENSION_RE.test(base)) {
    return `Refusing to send sensitive file (${base}).`;
  }

  return null;
}
