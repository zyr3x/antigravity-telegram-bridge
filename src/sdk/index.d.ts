export type AlertLevel = "none" | "info" | "success" | "warning" | "critical";
export type MediaKind = "photo" | "document" | "voice" | "audio" | "video" | "video_note";
export type VoiceReplyMode = "auto" | "always" | "only" | "off";
export type AgentEmbedMode = "photo_miniapp" | "photo" | "miniapp" | "off";
export type AgentEmbedTheme = "dark" | "light";
export type RouteMode = "interactive" | "notifications_only" | "capture_only";
export type UiWidgetKind = "table" | "chart" | "diff" | "cards" | "form" | "html";

export interface BotInfo {
  id: number;
  username?: string;
  first_name?: string;
}

export interface BotCommandSpec {
  command: string;
  description: string;
}

export interface AdminRecord {
  id: string;
  chatId?: string;
  username?: string;
  firstName?: string;
  addedAt?: string;
}

export interface TelegramRoute {
  id: string;
  label: string;
  chatId: string;
  threadId: number | null;
  chatType?: string;
  mode: RouteMode;
  conversationId: string | null;
  workspacePath?: string;
  projectId?: string;
  projectName?: string;
  isForum?: boolean;
  chatUsername?: string;
  model?: string;
  voiceMode?: VoiceReplyMode;
  autoReply?: boolean;
  liveProgress?: boolean;
  mentionOnly?: boolean;
  createdAt?: string;
  lastActivityAt?: string;
}

export interface QuietHoursConfig {
  enabled: boolean;
  start: string;
  end: string;
}

export interface BridgeEventsConfig {
  autoReplyOnStop: boolean;
  liveProgress: boolean;
  errorAlerts: boolean;
  smartActionButtons: boolean;
  paginatedReplies: boolean;
  forumTopicHub: boolean;
  agentEmbedMode: AgentEmbedMode;
  agentEmbedTheme: AgentEmbedTheme;
  voiceReplyOnVoice: boolean;
  voiceReplyMode: VoiceReplyMode;
  acceptIncomingVoice: boolean;
  notifyAllCompletions: boolean;
  notifyAllErrors: boolean;
  silentInfo: boolean;
  progressThrottleMs: number;
  maxFileSizeMb: number;
  quietHours: QuietHoursConfig;
}

export interface BridgeTtsConfig {
  provider: "auto" | "gemini" | "local";
  voice: string;
  geminiApiKey: string;
}

export interface SanitizedTtsConfig {
  provider: "auto" | "gemini" | "local";
  voice: string;
  hasGeminiKey: boolean;
  geminiKeySource: "stored" | "env" | "none";
  geminiKeyMasked: string;
}

export interface BridgeConfig {
  schemaVersion: number;
  botToken: string;
  botInfo: BotInfo | null;
  admins: AdminRecord[];
  enabled: boolean;
  pollingPaused: boolean;
  defaultModel: string;
  uploadsDir: string;
  events: BridgeEventsConfig;
  tts: BridgeTtsConfig;
  routes: TelegramRoute[];
}

export interface SanitizedBridgeConfig extends Omit<BridgeConfig, "botToken" | "tts"> {
  botToken: undefined;
  hasToken: boolean;
  botTokenMasked: string;
  tts: SanitizedTtsConfig;
}

export interface BridgeDaemonState {
  pid: number | null;
  owner: "sidecar" | "mcp-fallback" | null;
  startedAt: string | null;
  lastHeartbeat: string | null;
  status: "running" | "paused" | "idle" | "error" | "stopped";
  lastError: string | null;
}

export interface BridgeStats {
  messagesIn: number;
  messagesOut: number;
  localCommandsHandled: number;
  hookDeliveries: number;
  estimatedTokensSaved: number;
  errors: number;
  startedAt: string;
}

export interface PendingAskRecord {
  id: string;
  chatId: string;
  threadId: number | null;
  targetLabel?: string;
  conversationId: string | null;
  messageId: number | null;
  question: string;
  options: string[];
  status: "pending" | "answered";
  answer: string | null;
  answeredBy: string | null;
  asyncForward?: boolean;
  createdAt: string;
  answeredAt: string | null;
}

export interface PendingFormRecord {
  id: string;
  conversationId: string | null;
  chatId: string;
  threadId: number | null;
  title: string;
  fields: FormFieldSpec[];
  status: "pending" | "submitted";
  values: Record<string, unknown> | null;
  createdAt: string;
}

export interface BridgeState {
  schemaVersion: number;
  offset: number;
  pairing: {
    code: string;
    failedAttempts?: number;
    createdAt: string;
    expiresAt: string;
  } | null;
  sessions: Record<string, Record<string, unknown>>;
  messageMap: Record<
    string,
    { conversationId: string; routeId: string | null; threadId: number | null; ts: number }
  >;
  inbox: Array<Record<string, unknown>>;
  pendingAsks: Record<string, PendingAskRecord>;
  decks: Record<string, ReplyDeck>;
  pendingForms: Record<string, PendingFormRecord>;
  availableModels: Array<{ value: string; label: string }> | null;
  modelsUpdatedAt: string | null;
  stats: BridgeStats;
  daemon: BridgeDaemonState;
}

export interface BridgeStatus {
  configured: boolean;
  botInfo: BotInfo | null;
  daemon: BridgeDaemonState;
  stats: BridgeStats;
  routesCount: number;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface CreateTelegramBridgeOptions {
  dataDir?: string;
  botToken?: string;
  viewerUrl?: string;
}

export interface SendOptions {
  text?: string;
  level?: AlertLevel;
  chatId?: string | number;
  routeId?: string;
  threadId?: number | null;
  silent?: boolean;
  mediaPath?: string;
  mediaType?: MediaKind;
  ttsText?: string;
  ttsVoice?: string;
  ttsStyle?: string;
  replyMarkup?: InlineKeyboardMarkup | InlineKeyboardButton[][] | null;
}

export interface SendResult {
  ok: boolean;
  blocked?: boolean;
  messageId?: number | null;
  messageIds?: number[];
  chatId?: string;
  threadId?: number | null;
  mediaType?: string;
  engine?: string;
  sendKind?: string;
  error?: string;
}

export interface SpeakOptions {
  text: string;
  voice?: string;
  style?: string;
  caption?: string;
  chatId?: string | number;
  routeId?: string;
  threadId?: number | null;
  silent?: boolean;
}

export interface SpeakResult {
  ok: boolean;
  messageId?: number | null;
  messageIds?: number[];
  chatId?: string;
  threadId?: number | null;
  engine?: string;
  sendKind?: string;
  spokenText?: string;
  error?: string;
}

export interface DiffFileEntry {
  name: string;
  additions: number;
  deletions: number;
  lines: string[];
}

export interface FormFieldSpec {
  name: string;
  label?: string;
  type?: "text" | "number" | "boolean" | "select";
  options?: string[];
  default?: unknown;
  placeholder?: string;
}

export interface UiOptions {
  kind: UiWidgetKind;
  title: string;
  summary?: string;
  data?: Record<string, unknown>;
  htmlPath?: string;
  renderPhoto?: boolean;
  theme?: AgentEmbedTheme;
  gitDiffCwd?: string;
  buttonLabel?: string;
  chatId?: string | number;
  routeId?: string;
  threadId?: number | null;
  silent?: boolean;
  viewerUrl?: string;
}

export interface UiResult {
  ok: boolean;
  blocked?: boolean;
  deliveryMode?: "mini_app" | "standalone_html" | "photo_miniapp" | "photo_standalone_html";
  url?: string | null;
  formId?: string | null;
  messageId?: number | null;
  chatId?: string;
  threadId?: number | null;
  error?: string;
}

export interface AskOptions {
  question: string;
  options: string[];
  chatId?: string | number;
  routeId?: string;
  threadId?: number | null;
  silent?: boolean;
}

export interface AskResult {
  ok: boolean;
  askId?: string;
  messageId?: number | null;
  ask?: PendingAskRecord;
  error?: string;
}

export interface CreateTopicOptions {
  chatId: string | number;
  name: string;
  iconColor?: number | null;
}

export interface CreateTopicResult {
  ok: boolean;
  threadId?: number;
  route?: TelegramRoute;
  error?: string;
}

export type UnsubscribeFn = () => void;

export interface RouterCommandOptions {
  description?: string;
}

export interface RouterCommandContext {
  dataDir: string;
  config: BridgeConfig;
  msg: Record<string, unknown>;
  route: TelegramRoute;
  command: string;
  args: string;
  chatId: string;
  threadId: number | null;
  reply: (text: string, opts?: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export type RouterCommandHandler = (
  ctx: RouterCommandContext
) => Promise<unknown> | unknown;

export interface UpdateMiddlewareContext {
  dataDir: string;
  config: BridgeConfig;
  update: Record<string, unknown>;
  msg: Record<string, unknown>;
  chatId: string;
  threadId: number | null;
  route: TelegramRoute;
}

export interface UpdateMiddlewareResult {
  handled?: boolean;
  [key: string]: unknown;
}

export type UpdateMiddleware = (
  ctx: UpdateMiddlewareContext
) => Promise<UpdateMiddlewareResult | void> | UpdateMiddlewareResult | void;

export interface TelegramBridgeClient {
  readonly dataDir: string;
  getConfig(): SanitizedBridgeConfig;
  getState(): BridgeState;
  getRoutes(): TelegramRoute[];
  getStatus(): BridgeStatus;
  send(options: SendOptions): Promise<SendResult>;
  speak(options: SpeakOptions): Promise<SpeakResult>;
  ui(options: UiOptions): Promise<UiResult>;
  ask(options: AskOptions): Promise<AskResult>;
  createTopic(options: CreateTopicOptions): Promise<CreateTopicResult>;
  registerCommand(
    name: string,
    handler: RouterCommandHandler,
    cmdOptions?: RouterCommandOptions
  ): UnsubscribeFn;
  use(middleware: UpdateMiddleware): UnsubscribeFn;
  processUpdate(update: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export declare function createTelegramBridge(
  options?: CreateTelegramBridgeOptions
): TelegramBridgeClient;

// Smart UI building blocks
export declare const DEFAULT_VIEWER_URL: string;
export declare const MAX_WEBAPP_URL_LEN: number;

export interface SmartReplyOption {
  buttonText: string;
  replyValue: string;
}

export interface SmartReplyAnalysis {
  kind: "plain" | "plan" | "clarify" | "change";
  options: SmartReplyOption[];
  isPlan: boolean;
  isChange: boolean;
}

export interface ReplyDeck {
  id: string;
  conversationId?: string;
  chatId?: string;
  threadId?: number | null;
  pages: string[];
  rawMarkdown?: string;
  cwd?: string;
  smart?: Partial<SmartReplyAnalysis>;
  createdAt?: string;
}

export interface WorkspaceGitDiff {
  label: string;
  stat: string;
  patch: string;
  files: DiffFileEntry[];
}

export declare function encodeUiFragment(payloadObj: unknown): string;
export declare function decodeUiFragment<T = Record<string, unknown>>(b64url: string): T;
export declare function buildViewerUrl(payloadObj: unknown, baseUrl?: string): string;
export declare function analyzeAssistantReply(
  markdown: string,
  options?: { hasCwd?: boolean }
): SmartReplyAnalysis;
export declare function buildDeckKeyboard(
  deck: ReplyDeck,
  pageIndex?: number
): InlineKeyboardMarkup | null;
export declare function collectWorkspaceGitDiff(
  cwd: string,
  maxBytes?: number
): WorkspaceGitDiff | null;
export declare function parseUnifiedDiffFiles(patchText: string): DiffFileEntry[];
export declare function renderWidgetTelegramPreview(spec: {
  kind: UiWidgetKind | string;
  title?: string;
  summary?: string;
  data?: Record<string, unknown>;
}): string;

// Formatter building blocks
export declare function escapeHtml(str: unknown): string;
export declare function markdownToTelegramHtml(markdown: string): string;
export declare function splitMarkdownForTelegram(markdown: string, maxHtmlLen?: number): string[];
export declare function formatWithLevel(text: string, level?: AlertLevel): string;

// TTS building blocks
export interface SynthesizeSpeechOptions {
  text: string;
  voice?: string;
  style?: string;
  config?: Partial<BridgeConfig>;
  workDir?: string;
}

export interface SynthesizeSpeechResult {
  ok: boolean;
  path?: string;
  sendKind?: "voice" | "audio";
  engine?: string;
  error?: string;
}

export interface TranscodedVoiceResult {
  path: string;
  isTemp: boolean;
  sendKind: "voice" | "audio";
}

export declare function synthesizeSpeech(
  options: SynthesizeSpeechOptions
): Promise<SynthesizeSpeechResult>;
export declare function stripMarkdownForSpeech(markdown: string, maxChars?: number): string;
export declare function ensureVoiceOggOpus(
  inputPath: string,
  workDir?: string
): Promise<TranscodedVoiceResult>;

// Security & secret hygiene
export declare function isBlockedMediaPath(
  filePath: string,
  pluginDataDir?: string
): string | null;
export declare function redactToken(text: unknown, token?: string): string;

// Paths & storage
export interface DataPaths {
  dataDir: string;
  configPath: string;
  statePath: string;
  eventsPath: string;
  lockPath: string;
  uploadsDir: string;
}

export declare function resolveDataDir(
  argv?: string[],
  options?: { recordPointer?: boolean }
): string;
export declare function getDataPaths(dataDir: string): DataPaths;
export declare function loadConfig(dataDir: string): BridgeConfig;
export declare function loadState(dataDir: string): BridgeState;
export declare function sanitizeConfigForUi(config: BridgeConfig): SanitizedBridgeConfig;

// Router & extension registry
export declare const BOT_COMMANDS: readonly BotCommandSpec[];
export declare function getAllBotCommands(): BotCommandSpec[];
export declare function registerRouterCommand(
  name: string,
  handler: RouterCommandHandler,
  options?: RouterCommandOptions
): UnsubscribeFn;
export declare function unregisterRouterCommand(name: string): boolean;
export declare function registerUpdateMiddleware(fn: UpdateMiddleware): UnsubscribeFn;
export declare function unregisterUpdateMiddleware(fn: UpdateMiddleware): boolean;
export declare function clearRouterExtensions(): void;
export declare function processTelegramUpdate(
  dataDir: string,
  update: Record<string, unknown>
): Promise<Record<string, unknown>>;

// Generative UI <agent-embed> utilities
export interface ExtractedAgentEmbed {
  raw: string;
  src: string;
  filePath: string | null;
}

export interface ExtractAgentEmbedsResult {
  cleanMarkdown: string;
  embeds: ExtractedAgentEmbed[];
}

export interface ResolvedEmbedHtmlResult {
  ok: boolean;
  blocked?: boolean;
  error?: string;
  filePath?: string;
  fileName?: string;
  html?: string;
  title?: string;
  readableText?: string;
  bytes?: number;
}

export interface RenderHtmlToPngOptions {
  theme?: AgentEmbedTheme;
  width?: number;
  deviceScaleFactor?: number;
  dataDir?: string;
  timeoutMs?: number;
  browserPath?: string;
  allowTailwindFetch?: boolean;
}

export interface RenderHtmlToPngResult {
  ok: boolean;
  path?: string;
  width?: number;
  height?: number;
  bytes?: number;
  renderer?: "cdp" | "cli";
  error?: string;
}

export declare function extractAgentEmbeds(markdown: string): ExtractAgentEmbedsResult;
export declare function resolveSafeEmbedHtml(
  srcOrPath: string,
  dataDir?: string
): ResolvedEmbedHtmlResult;
export declare function extractHtmlReadableText(html: string, maxLen?: number): string;
export declare function extractHtmlTitle(html: string, fallbackName?: string): string;
export declare function wrapAntigravityHtml(
  html: string,
  options?: { theme?: AgentEmbedTheme; inlineTailwindJs?: string; forIframe?: boolean }
): string;
export declare function findHeadlessBrowser(explicitPath?: string): string | null;
export declare function renderHtmlToPng(
  html: string,
  options?: RenderHtmlToPngOptions
): Promise<RenderHtmlToPngResult>;
export declare function buildEmbedViewerPayload(options: {
  html: string;
  title?: string;
  summary?: string;
  fileName?: string;
  botUsername?: string;
  theme?: AgentEmbedTheme;
}): Record<string, unknown>;
