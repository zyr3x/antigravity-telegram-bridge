import fs from "node:fs";
import path from "node:path";

const API_BASE = "https://api.telegram.org";
const MAX_RETRIES = 3;

export function redactToken(text, token = "") {
  let out = String(text ?? "");
  if (token) {
    out = out.split(token).join("[REDACTED]");
  }
  return out.replace(/bot\d{5,15}:[A-Za-z0-9_-]{10,}/g, "bot[REDACTED]");
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error("Aborted"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason || new Error("Aborted"));
      },
      { once: true }
    );
  });
}

async function telegramRequest(token, method, body = null, options = {}) {
  const { timeoutMs = 15_000, signal = null, isFormData = false } = options;
  const url = `${API_BASE}/bot${token}/${method}`;
  let lastError = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
    const onExternalAbort = () => controller.abort(signal.reason || new Error("Aborted"));
    signal?.addEventListener("abort", onExternalAbort, { once: true });

    try {
      const init = {
        method: body ? "POST" : "GET",
        signal: controller.signal,
      };
      if (body) {
        if (isFormData) {
          init.body = body;
        } else {
          init.headers = { "Content-Type": "application/json" };
          init.body = JSON.stringify(body);
        }
      }

      const res = await fetch(url, init);
      const text = await res.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = { ok: false, description: text || `HTTP ${res.status}` };
      }

      if (res.ok && data?.ok) {
        return { ok: true, result: data.result };
      }

      lastError = data?.description || `HTTP ${res.status}`;
      const errorCode = data?.error_code || res.status;

      // Rate limit (429): honor Telegram retry_after
      if (errorCode === 429) {
        const retryAfter = Number(data?.parameters?.retry_after || 2 ** attempt);
        await sleep(Math.min(retryAfter, 30) * 1000, signal);
        continue;
      }

      // 5xx transient server error
      if (errorCode >= 500) {
        await sleep(1000 * 2 ** attempt, signal);
        continue;
      }

      // 4xx client error — do not retry
      return { ok: false, errorCode, error: redactToken(lastError, token), raw: data };
    } catch (err) {
      if (signal?.aborted) {
        return { ok: false, aborted: true, error: "Aborted" };
      }
      lastError = redactToken(err?.message || String(err), token);
      if (attempt < MAX_RETRIES - 1) {
        await sleep(1000 * 2 ** attempt, signal);
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  return { ok: false, error: redactToken(lastError || "Unknown Telegram API error", token) };
}

export async function getMe(token) {
  return telegramRequest(token, "getMe", null, { timeoutMs: 10_000 });
}

export async function setMyCommands(token, commands) {
  return telegramRequest(token, "setMyCommands", { commands }, { timeoutMs: 10_000 });
}

export async function getUpdates(token, { offset = 0, timeout = 25, allowedUpdates = ["message", "callback_query"], signal = null } = {}) {
  const payload = {
    timeout,
    allowed_updates: allowedUpdates,
  };
  if (offset > 0) payload.offset = offset;
  return telegramRequest(token, "getUpdates", payload, {
    timeoutMs: (timeout + 12) * 1000,
    signal,
  });
}

export async function sendMessage(
  token,
  {
    chatId,
    text,
    threadId = null,
    parseMode = "HTML",
    disableNotification = false,
    replyToMessageId = null,
    replyMarkup = null,
  }
) {
  const payload = {
    chat_id: chatId,
    text,
  };
  if (parseMode && parseMode.toLowerCase() !== "none") {
    payload.parse_mode = parseMode;
  }
  if (threadId != null && threadId !== "") {
    payload.message_thread_id = Number(threadId);
  }
  if (disableNotification) {
    payload.disable_notification = true;
  }
  if (replyToMessageId) {
    payload.reply_parameters = {
      message_id: Number(replyToMessageId),
      allow_sending_without_reply: true,
    };
  }
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }

  const res = await telegramRequest(token, "sendMessage", payload);
  // Automatic plain-text fallback if Telegram rejects HTML entities
  if (!res.ok && payload.parse_mode && /can't parse entities/i.test(res.error || "")) {
    delete payload.parse_mode;
    return telegramRequest(token, "sendMessage", payload);
  }
  return res;
}

export async function editMessageText(
  token,
  { chatId, messageId, text, parseMode = "HTML", replyMarkup = null }
) {
  const payload = {
    chat_id: chatId,
    message_id: Number(messageId),
    text,
  };
  if (parseMode && parseMode.toLowerCase() !== "none") {
    payload.parse_mode = parseMode;
  }
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }
  const res = await telegramRequest(token, "editMessageText", payload);
  if (!res.ok && /message is not modified/i.test(res.error || "")) {
    return { ok: true, unchanged: true };
  }
  if (!res.ok && payload.parse_mode && /can't parse entities/i.test(res.error || "")) {
    delete payload.parse_mode;
    return telegramRequest(token, "editMessageText", payload);
  }
  return res;
}

export async function deleteMessage(token, { chatId, messageId }) {
  return telegramRequest(token, "deleteMessage", {
    chat_id: chatId,
    message_id: Number(messageId),
  });
}

export async function sendChatAction(token, { chatId, action = "typing", threadId = null }) {
  const payload = { chat_id: chatId, action };
  if (threadId != null && threadId !== "") {
    payload.message_thread_id = Number(threadId);
  }
  return telegramRequest(token, "sendChatAction", payload, { timeoutMs: 8000 });
}

export async function answerCallbackQuery(token, { callbackQueryId, text = "", showAlert = false }) {
  return telegramRequest(
    token,
    "answerCallbackQuery",
    {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert,
    },
    { timeoutMs: 8000 }
  );
}

export async function createForumTopic(token, { chatId, name, iconColor = null }) {
  const payload = {
    chat_id: chatId,
    name: String(name).slice(0, 128),
  };
  if (iconColor) payload.icon_color = iconColor;
  return telegramRequest(token, "createForumTopic", payload);
}

export async function editForumTopic(token, { chatId, threadId, name }) {
  const payload = {
    chat_id: chatId,
    message_thread_id: Number(threadId),
    name: String(name).slice(0, 128),
  };
  const res = await telegramRequest(token, "editForumTopic", payload);
  if (!res.ok && /topic_not_modified|not modified/i.test(res.error || "")) {
    return { ok: true, unchanged: true };
  }
  return res;
}

const MEDIA_ENDPOINTS = {
  photo: { method: "sendPhoto", field: "photo", mime: "image/png" },
  voice: { method: "sendVoice", field: "voice", mime: "audio/ogg" },
  audio: { method: "sendAudio", field: "audio", mime: "audio/mpeg" },
  video: { method: "sendVideo", field: "video", mime: "video/mp4" },
  video_note: { method: "sendVideoNote", field: "video_note", mime: "video/mp4" },
  document: { method: "sendDocument", field: "document", mime: "application/octet-stream" },
};

function inferUploadMime(fileName, fallback) {
  const ext = path.extname(fileName || "").toLowerCase();
  const map = {
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".wav": "audio/wav",
    ".aiff": "audio/aiff",
    ".flac": "audio/flac",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
  };
  return map[ext] || fallback;
}

export async function sendMedia(
  token,
  kind,
  {
    chatId,
    filePath,
    caption = "",
    threadId = null,
    disableNotification = false,
    parseMode = "HTML",
    title = "",
    replyMarkup = null,
    replyToMessageId = null,
  }
) {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `File not found: ${filePath}` };
  }
  const bytes = fs.readFileSync(filePath);
  const fileName = path.basename(filePath);

  const attemptSend = async (targetKind, opts) => {
    const spec = MEDIA_ENDPOINTS[targetKind] || MEDIA_ENDPOINTS.document;
    const mime = inferUploadMime(fileName, spec.mime);
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append(spec.field, new Blob([bytes], { type: mime }), fileName);
    if (targetKind === "audio" && title) {
      form.append("title", String(title).slice(0, 120));
    }
    if (opts.caption) {
      form.append("caption", String(opts.caption).slice(0, 1024));
      if (opts.parseMode && opts.parseMode.toLowerCase() !== "none") {
        form.append("parse_mode", opts.parseMode);
      }
    }
    if (threadId != null && threadId !== "") {
      form.append("message_thread_id", String(threadId));
    }
    if (opts.replyToMessageId) {
      form.append("reply_to_message_id", String(opts.replyToMessageId));
    }
    if (disableNotification) {
      form.append("disable_notification", "true");
    }
    if (replyMarkup) {
      form.append("reply_markup", JSON.stringify(replyMarkup));
    }
    return telegramRequest(token, spec.method, form, { timeoutMs: 90_000, isFormData: true });
  };

  let curKind = kind;
  let curOpts = { caption, parseMode, replyToMessageId };
  let res = await attemptSend(curKind, curOpts);

  if (!res.ok && curOpts.replyToMessageId && /replied? message|message to be replied not found/i.test(res.error || "")) {
    curOpts = { ...curOpts, replyToMessageId: null };
    res = await attemptSend(curKind, curOpts);
  }
  if (!res.ok && curOpts.caption && curOpts.parseMode && /can't parse entities|caption is too long/i.test(res.error || "")) {
    const plain = String(curOpts.caption).replace(/<[^>]+>/g, "").slice(0, 1024);
    curOpts = { ...curOpts, caption: plain, parseMode: "none" };
    res = await attemptSend(curKind, curOpts);
  }
  if (
    !res.ok &&
    curKind === "photo" &&
    /PHOTO_INVALID_DIMENSIONS|IMAGE_PROCESS_FAILED|PHOTO_EXT_INVALID|FILE_TOO_BIG/i.test(res.error || "")
  ) {
    curKind = "document";
    res = await attemptSend(curKind, curOpts);
  }
  return res;
}

export function extractAttachmentInfo(msg) {
  if (!msg || typeof msg !== "object") return null;
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const largest = msg.photo[msg.photo.length - 1];
    return { fileId: largest.file_id, fileType: "photo", fileName: null, fileSize: largest.file_size || 0 };
  }
  // Check animation BEFORE document because Telegram sets both on GIFs/MP4 animations
  if (msg.animation) {
    return {
      fileId: msg.animation.file_id,
      fileType: "animation",
      fileName: msg.animation.file_name || null,
      fileSize: msg.animation.file_size || 0,
      duration: msg.animation.duration || 0,
    };
  }
  if (msg.video_note) {
    return {
      fileId: msg.video_note.file_id,
      fileType: "video_note",
      fileName: null,
      fileSize: msg.video_note.file_size || 0,
      duration: msg.video_note.duration || 0,
    };
  }
  if (msg.video) {
    return {
      fileId: msg.video.file_id,
      fileType: "video",
      fileName: msg.video.file_name || null,
      fileSize: msg.video.file_size || 0,
      duration: msg.video.duration || 0,
    };
  }
  if (msg.voice) {
    return {
      fileId: msg.voice.file_id,
      fileType: "voice",
      fileName: null,
      fileSize: msg.voice.file_size || 0,
      duration: msg.voice.duration || 0,
    };
  }
  if (msg.audio) {
    return {
      fileId: msg.audio.file_id,
      fileType: "audio",
      fileName: msg.audio.file_name || msg.audio.title || null,
      fileSize: msg.audio.file_size || 0,
      duration: msg.audio.duration || 0,
    };
  }
  if (msg.document) {
    return {
      fileId: msg.document.file_id,
      fileType: "document",
      fileName: msg.document.file_name || null,
      fileSize: msg.document.file_size || 0,
    };
  }
  // Static (.webp) and video (.webm) stickers are supported by read_file; skip Lottie (.tgs) binary
  if (msg.sticker && !msg.sticker.is_animated) {
    return {
      fileId: msg.sticker.file_id,
      fileType: msg.sticker.is_video ? "video_sticker" : "sticker",
      fileName: null,
      fileSize: msg.sticker.file_size || 0,
      emoji: msg.sticker.emoji || "",
    };
  }
  return null;
}

export async function downloadAttachment(token, msg, uploadsDir, maxSizeMb = 20) {
  const info = extractAttachmentInfo(msg);
  if (!info) return null;

  if (info.fileSize > maxSizeMb * 1024 * 1024) {
    return { ...info, skipped: true, reason: `Exceeds ${maxSizeMb} MB limit` };
  }

  const fileMeta = await telegramRequest(token, "getFile", { file_id: info.fileId }, { timeoutMs: 15_000 });
  if (!fileMeta.ok || !fileMeta.result?.file_path) {
    const rawErr = String(fileMeta.error || "getFile failed");
    const friendly = /file is too big/i.test(rawErr)
      ? "Exceeds Telegram Bot API 20 MB limit — send a shorter clip or share a link"
      : rawErr;
    return { ...info, error: friendly };
  }

  const serverPath = fileMeta.result.file_path;
  // Normalize Telegram's `.oga` (Ogg Opus) -> `.ogg` and `.mpga` -> `.mp3`
  // so Antigravity's multimodal `read_file` audio player natively recognizes voice/audio files.
  const defaultExtMap = {
    voice: ".ogg",
    audio: ".mp3",
    video_note: ".mp4",
    video: ".mp4",
    animation: ".mp4",
    photo: ".jpg",
    sticker: ".webp",
    video_sticker: ".webm",
  };
  let ext = path.extname(info.fileName || serverPath || "").toLowerCase();
  if (ext === ".oga") ext = ".ogg";
  else if (ext === ".mpga") ext = ".mp3";
  else if (!ext) ext = defaultExtMap[info.fileType] || ".bin";

  const stemRaw = info.fileName
    ? path.basename(info.fileName, path.extname(info.fileName))
    : `${info.fileType}_${info.fileId.slice(0, 14)}`;
  const rawName = `${stemRaw}${ext}`;
  const safeName =
    rawName.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "") ||
    `${info.fileType}_${Date.now()}.bin`;

  const resolvedUploadsDir = path.resolve(uploadsDir);
  fs.mkdirSync(resolvedUploadsDir, { recursive: true, mode: 0o700 });
  let destPath = path.resolve(resolvedUploadsDir, safeName);
  if (!destPath.startsWith(resolvedUploadsDir + path.sep)) {
    return { ...info, error: "Blocked unsafe attachment filename" };
  }
  let counter = 1;
  while (fs.existsSync(destPath)) {
    const ext = path.extname(safeName);
    const base = path.basename(safeName, ext);
    destPath = path.resolve(resolvedUploadsDir, `${base}_${counter}${ext}`);
    counter++;
  }

  const fileUrl = `${API_BASE}/file/bot${token}/${serverPath}`;
  try {
    const res = await fetch(fileUrl, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) {
      return { ...info, error: `Download HTTP ${res.status}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(destPath, buf, { mode: 0o600 });
    return { ...info, localPath: destPath, bytes: buf.length };
  } catch (err) {
    return { ...info, error: redactToken(err?.message || String(err), token) };
  }
}

export async function sendBufferDocument(
  token,
  {
    chatId,
    buffer,
    fileName,
    mimeType = "text/plain;charset=utf-8",
    caption = "",
    threadId = null,
    disableNotification = false,
    parseMode = "HTML",
    replyMarkup = null,
  }
) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("document", new Blob([buffer], { type: mimeType }), fileName);
  if (caption) {
    form.append("caption", caption.slice(0, 1024));
    if (parseMode && parseMode.toLowerCase() !== "none") {
      form.append("parse_mode", parseMode);
    }
  }
  if (threadId != null && threadId !== "") {
    form.append("message_thread_id", String(threadId));
  }
  if (disableNotification) {
    form.append("disable_notification", "true");
  }
  if (replyMarkup) {
    form.append("reply_markup", JSON.stringify(replyMarkup));
  }
  return telegramRequest(token, "sendDocument", form, { timeoutMs: 60_000, isFormData: true });
}

export function buildInlineKeyboard(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const inline_keyboard = rows
    .map((row) =>
      (Array.isArray(row) ? row : [row])
        .filter((btn) => btn && btn.text && (btn.callback_data || btn.url || btn.web_app?.url))
        .map((btn) => {
          if (btn.web_app?.url) {
            return { text: String(btn.text), web_app: { url: String(btn.web_app.url) } };
          }
          if (btn.url) {
            return { text: String(btn.text), url: String(btn.url) };
          }
          return { text: String(btn.text), callback_data: String(btn.callback_data).slice(0, 64) };
        })
    )
    .filter((row) => row.length > 0);
  return inline_keyboard.length > 0 ? { inline_keyboard } : null;
}
