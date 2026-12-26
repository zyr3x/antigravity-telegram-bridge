import fs from "node:fs";
import path from "node:path";

function readLines(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

function parseJsonLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function lookupFullStep(transcriptPath, targetStepIndex) {
  const dir = path.dirname(transcriptPath);
  const fullPath = path.join(dir, "transcript_full.jsonl");
  if (!fs.existsSync(fullPath)) return null;

  const lines = readLines(fullPath);
  for (let i = lines.length - 1; i >= 0; i--) {
    const entry = parseJsonLine(lines[i]);
    if (entry && entry.step_index === targetStepIndex) {
      return entry;
    }
  }
  return null;
}

/**
 * Extracts the latest assistant text response from an Antigravity transcript.jsonl
 * (after the most recent USER_INPUT step). Automatically resolves truncated content
 * via sibling transcript_full.jsonl when truncated_fields includes "content".
 */
export function extractLastAssistantTurn(transcriptPath) {
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    return null;
  }

  const lines = readLines(transcriptPath);
  if (lines.length === 0) return null;

  // Walk backwards until we hit USER_INPUT (boundary of current turn)
  let bestResponse = null;
  let lastError = null;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let model = null;

  for (let i = lines.length - 1; i >= 0; i--) {
    const entry = parseJsonLine(lines[i]);
    if (!entry) continue;

    if (entry.type === "USER_INPUT") {
      break;
    }

    if (entry.type === "PLANNER_RESPONSE") {
      if (typeof entry.input_tokens === "number") totalInputTokens += entry.input_tokens;
      if (typeof entry.output_tokens === "number") totalOutputTokens += entry.output_tokens;
      if (!model && entry.model) model = entry.model;
      if (!lastError && entry.error) lastError = entry.error;

      if (!bestResponse && typeof entry.content === "string" && entry.content.trim().length > 0) {
        let resolved = entry;
        if (
          Array.isArray(entry.truncated_fields) &&
          entry.truncated_fields.includes("content") &&
          typeof entry.step_index === "number"
        ) {
          const full = lookupFullStep(transcriptPath, entry.step_index);
          if (full && typeof full.content === "string" && full.content.length >= entry.content.length) {
            resolved = full;
          }
        }
        bestResponse = {
          stepIndex: resolved.step_index ?? null,
          content: resolved.content.trim(),
          model: resolved.model || model,
          createdAt: resolved.created_at || null,
        };
      }
    }
  }

  if (!bestResponse && !lastError) return null;

  return {
    stepIndex: bestResponse?.stepIndex ?? null,
    content: bestResponse?.content || "",
    error: lastError,
    model: bestResponse?.model || model,
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    createdAt: bestResponse?.createdAt || new Date().toISOString(),
  };
}
