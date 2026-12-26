import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const GEMINI_PREBUILT_VOICES = new Set([
  "Kore",
  "Puck",
  "Charon",
  "Aoede",
  "Fenrir",
  "Algenib",
  "Gacrux",
  "Sulafat",
  "Enceladus",
  "Leda",
  "Orus",
  "Zephyr",
]);

/**
 * Resolves ffmpeg across GUI/daemon environments where PATH may omit Homebrew.
 */
export function resolveFfmpegBin() {
  const candidates = [
    process.env.FFMPEG_PATH,
    path.join(os.homedir(), "homebrew", "bin", "ffmpeg"),
    "/opt/homebrew/bin/ffmpeg",
    "/usr/local/bin/ffmpeg",
    "/usr/bin/ffmpeg",
    "ffmpeg",
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin === "ffmpeg") return bin;
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

/**
 * Strips Markdown formatting, file:// links, code blocks, and structural headers
 * into clean, natural prose suitable for speech synthesis.
 */
export function stripMarkdownForSpeech(markdown, maxChars = 700) {
  let s = String(markdown || "");
  // Remove fenced code blocks
  s = s.replace(/```[\s\S]*?```/g, " ");
  // Replace markdown links [label](url) -> label (drop bare file.mjs#L10-L20 code refs)
  s = s.replace(/\[([^\]]+)\]\((?:file|https?|customization):\/\/[^)]+\)/gi, (_, label) => {
    if (/^[a-z0-9_.-]+#L\d+/i.test(label.trim())) return "";
    return label;
  });
  // Drop bare URLs
  s = s.replace(/https?:\/\/\S+/gi, "");
  // Drop template lines like "- Ref: ..." or "- Docs: ..."
  s = s.replace(/^\s*[-*•]\s*\*{0,2}(?:Ref|Docs|File|Changed)\s*:\*{0,2}.*$/gim, "");
  // Strip heading hashes and common template tags
  s = s.replace(
    /^#{1,6}\s*(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\s*)?(?:OK|ANSWER|DONE|DEPLOYED|CHANGE|BUG|PLAN|CLARIFY|PROGRESS|TESTS)\s*:?\s*/gimu,
    ""
  );
  s = s.replace(/^#{1,6}\s*/gm, "");
  // Strip inline code/bold/italic markers and bullets
  s = s.replace(/[*_`~]+/g, "");
  s = s.replace(/^\s*[-*•]\s+/gm, "");
  // Remove leading decorative emojis while keeping letters, digits, punctuation
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "");
  // Collapse whitespace
  s = s.replace(/\s+/g, " ").trim();

  if (s.length <= maxChars) return s;
  const cut = s.slice(0, maxChars);
  const lastSentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return (lastSentence > maxChars * 0.45 ? cut.slice(0, lastSentence + 1) : cut).trim();
}

/**
 * Converts any audio/video file (.wav, .aiff, .mp3, .m4a, .mp4) to 48 kHz mono Ogg Opus
 * so Telegram renders a native playable Voice Message bubble with waveform bars.
 */
export async function ensureVoiceOggOpus(inputPath, workDir = os.tmpdir()) {
  const ext = path.extname(inputPath).toLowerCase();
  if (ext === ".ogg" || ext === ".opus") {
    return { path: inputPath, isTemp: false, sendKind: "voice" };
  }

  const ffmpeg = resolveFfmpegBin();
  if (!ffmpeg) {
    return { path: inputPath, isTemp: false, sendKind: "audio" };
  }

  const outPath = path.join(
    workDir,
    `tg_voice_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.ogg`
  );

  try {
    await execFileAsync(
      ffmpeg,
      [
        "-y",
        "-loglevel",
        "error",
        "-i",
        inputPath,
        "-vn",
        "-c:a",
        "libopus",
        "-b:a",
        "48k",
        "-vbr",
        "on",
        "-application",
        "voip",
        "-ac",
        "1",
        "-ar",
        "48000",
        outPath,
      ],
      { timeout: 30_000 }
    );
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
      return { path: outPath, isTemp: true, sendKind: "voice" };
    }
  } catch {
    // Fall back to sendAudio with original file if ffmpeg/libopus isn't available
  }
  return { path: inputPath, isTemp: false, sendKind: "audio" };
}

function resolveGeminiApiKey(config = {}) {
  const key =
    config?.tts?.geminiApiKey ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    "";
  return String(key).trim();
}

function pickGeminiVoice(voice) {
  if (!voice || voice === "auto") return "Kore";
  if (voice.startsWith("voice_") || voice.startsWith("voicekey_")) return voice;
  for (const v of GEMINI_PREBUILT_VOICES) {
    if (v.toLowerCase() === String(voice).toLowerCase()) return v;
  }
  return "Kore";
}

async function synthesizeViaGeminiTts({ text, voice, style, apiKey, workDir }) {
  const contentItem = {
    type: "text",
    text,
  };
  if (style && String(style).trim()) {
    contentItem.annotations = [
      {
        type: "speech_metadata",
        style: String(style).trim().slice(0, 140),
      },
    ];
  }

  const body = {
    model: "gemini-3.8-flash-tts",
    store: false,
    input: [
      {
        type: "user_input",
        content: [contentItem],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ voice: pickGeminiVoice(voice) }],
    },
  };

  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini TTS HTTP ${res.status}: ${errText.slice(0, 200)}`);
  }

  const json = await res.json();
  const audioPart = (json.steps || [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content || [])
    .filter((c) => c.type === "audio" && c.data)
    .pop();

  if (!audioPart?.data) {
    throw new Error("Gemini TTS response contained no audio data");
  }

  const wavPath = path.join(
    workDir,
    `tg_gemini_tts_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.wav`
  );
  fs.writeFileSync(wavPath, Buffer.from(audioPart.data, "base64"), { mode: 0o600 });

  try {
    const converted = await ensureVoiceOggOpus(wavPath, workDir);
    if (converted.isTemp && converted.path !== wavPath) {
      fs.rmSync(wavPath, { force: true });
      return { ok: true, path: converted.path, sendKind: converted.sendKind, engine: "gemini-3.8-flash-tts" };
    }
    return { ok: true, path: wavPath, sendKind: "audio", engine: "gemini-3.8-flash-tts" };
  } catch (err) {
    fs.rmSync(wavPath, { force: true });
    throw err;
  }
}

async function synthesizeViaLocalOs({ text, voice, workDir }) {
  const isCyrillic = /[А-Яа-яЁё]/.test(text);
  const platform = process.platform;
  const stamp = `${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

  if (platform === "darwin" && fs.existsSync("/usr/bin/say")) {
    const rawPath = path.join(workDir, `tg_say_${stamp}.aiff`);
    const preferredVoice =
      voice && voice !== "auto" && !GEMINI_PREBUILT_VOICES.has(voice) && !voice.startsWith("voice_")
        ? voice
        : isCyrillic
          ? "Milena"
          : "Samantha";

    try {
      await execFileAsync("/usr/bin/say", ["-v", preferredVoice, "-o", rawPath, text], {
        timeout: 30_000,
      });
    } catch {
      // Retry with macOS default system voice if preferred locale voice isn't installed
      await execFileAsync("/usr/bin/say", ["-o", rawPath, text], { timeout: 30_000 });
    }

    const converted = await ensureVoiceOggOpus(rawPath, workDir);
    if (converted.isTemp && converted.path !== rawPath) {
      fs.rmSync(rawPath, { force: true });
      return { ok: true, path: converted.path, sendKind: converted.sendKind, engine: "macos-say-opus" };
    }
    return { ok: true, path: rawPath, sendKind: "audio", engine: "macos-say" };
  }

  if (platform === "win32") {
    const wavPath = path.join(workDir, `tg_win_tts_${stamp}.wav`);
    const psScript = [
      "Add-Type -AssemblyName System.Speech;",
      "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
      `$s.SetOutputToWaveFile('${wavPath.replace(/'/g, "''")}');`,
      "$t = [Console]::In.ReadToEnd();",
      "$s.Speak($t);",
      "$s.Dispose();",
    ].join(" ");
    await new Promise((resolve, reject) => {
      const child = execFile(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", psScript],
        { timeout: 30_000 },
        (err) => (err ? reject(err) : resolve())
      );
      child.stdin?.end(text, "utf8");
    });
    const converted = await ensureVoiceOggOpus(wavPath, workDir);
    if (converted.isTemp && converted.path !== wavPath) {
      fs.rmSync(wavPath, { force: true });
      return { ok: true, path: converted.path, sendKind: converted.sendKind, engine: "windows-tts-opus" };
    }
    return { ok: true, path: wavPath, sendKind: "audio", engine: "windows-tts" };
  }

  // Linux fallback: espeak-ng / espeak
  for (const bin of ["espeak-ng", "espeak"]) {
    try {
      const wavPath = path.join(workDir, `tg_linux_tts_${stamp}.wav`);
      await execFileAsync(bin, ["-v", isCyrillic ? "ru" : "en", "-w", wavPath, text], {
        timeout: 30_000,
      });
      const converted = await ensureVoiceOggOpus(wavPath, workDir);
      if (converted.isTemp && converted.path !== wavPath) {
        fs.rmSync(wavPath, { force: true });
        return { ok: true, path: converted.path, sendKind: converted.sendKind, engine: `${bin}-opus` };
      }
      return { ok: true, path: wavPath, sendKind: "audio", engine: bin };
    } catch {
      // try next
    }
  }

  return {
    ok: false,
    error: "No TTS engine available. Set a Gemini API Key in Dashboard → Events (for gemini-3.8-flash-tts) or install espeak-ng/ffmpeg.",
  };
}

/**
 * Synthesizes speech into a Telegram-ready Ogg Opus voice file (or audio fallback).
 * Automatically uses Gemini 3.8 Flash TTS when an API key is configured, with zero-key OS TTS fallback.
 */
export async function synthesizeSpeech({
  text,
  voice = "auto",
  style = "",
  config = {},
  workDir = os.tmpdir(),
}) {
  const cleaned = String(text || "").trim();
  if (!cleaned) {
    return { ok: false, error: "Empty text for speech synthesis" };
  }

  const provider = config?.tts?.provider || "auto";
  const apiKey = resolveGeminiApiKey(config);

  if (apiKey && provider !== "local") {
    try {
      return await synthesizeViaGeminiTts({
        text: cleaned,
        voice: voice !== "auto" ? voice : config?.tts?.voice || "Kore",
        style,
        apiKey,
        workDir,
      });
    } catch (err) {
      if (provider === "gemini") {
        return { ok: false, error: err?.message || String(err) };
      }
      // In "auto" mode, degrade gracefully to local OS TTS
    }
  }

  return synthesizeViaLocalOs({
    text: cleaned,
    voice: voice !== "auto" ? voice : config?.tts?.voice || "auto",
    workDir,
  });
}
