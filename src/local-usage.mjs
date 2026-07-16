import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { recentMonthKeys } from "./usage-window.mjs";

const TOKEN_FIELDS = [
  "input_tokens",
  "output_tokens",
  "cache_creation_input_tokens",
  "cache_read_input_tokens",
];

const CODEX_USAGE_FIELDS = [
  "input_tokens",
  "cached_input_tokens",
  "output_tokens",
  "reasoning_output_tokens",
  "total_tokens",
];

const MAX_TRACKED_RECORDS = 2_000_000;
const MAX_SCANNER_RECORD_CHARS = 8 * 1024 * 1024;

function boundedLimit(value, maximum, field) {
  if (!Number.isInteger(value) || value <= 0 || value > maximum) {
    throw new TypeError(`${field} must be a positive integer no greater than ${maximum}`);
  }

  return value;
}

function assertCapacity(collection, key, limit, field) {
  if (!collection.has(key) && collection.size >= limit) {
    throw new RangeError(`${field} exceeded the safe in-memory limit`);
  }
}

function fingerprint(parts) {
  const hash = createHash("sha256");
  for (const part of parts) {
    const value = String(part);
    hash.update(String(Buffer.byteLength(value, "utf8")));
    hash.update(":");
    hash.update(value);
  }
  return hash.digest("base64url");
}

function codexReplayKey(event) {
  const info = event?.payload?.info;
  const lastUsage = info?.last_token_usage;
  const totalUsage = info?.total_token_usage;

  return fingerprint([
    event?.payload?.type ?? "",
    event?.payload?.model ?? "",
    info?.model ?? "",
    ...CODEX_USAGE_FIELDS.map((field) => lastUsage?.[field] ?? ""),
    ...CODEX_USAGE_FIELDS.map((field) => totalUsage?.[field] ?? ""),
  ]);
}

function safeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function monthKey(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function createUsageAccumulator(
  now = new Date(),
  { maxTrackedRecords = MAX_TRACKED_RECORDS } = {},
) {
  const recordLimit = boundedLimit(
    maxTrackedRecords,
    MAX_TRACKED_RECORDS,
    "maxTrackedRecords",
  );
  const monthKeys = recentMonthKeys(now);
  const codexMonthly = new Map(monthKeys.map((key) => [key, 0]));
  const codexTotals = new Map();
  const seenCodexEvents = new Set();
  const claudeEntries = [];
  const claudeExactIndexes = new Map();
  const claudeMessageIndexes = new Map();
  let codexTotalTokens = 0;
  let codexEvents = 0;

  function addCodex(timestamp, tokens) {
    if (!Number.isSafeInteger(tokens) || tokens <= 0) {
      return;
    }

    codexTotalTokens += tokens;
    const key = monthKey(timestamp);
    if (key !== null && codexMonthly.has(key)) {
      codexMonthly.set(key, codexMonthly.get(key) + tokens);
    }
  }

  function normalizeCodexUsage(value) {
    if (value === null || typeof value !== "object") {
      return null;
    }

    const usage = Object.fromEntries(
      CODEX_USAGE_FIELDS.map((field) => [field, safeInteger(value[field])]),
    );
    if (usage.total_tokens === 0) {
      usage.total_tokens = usage.input_tokens + usage.output_tokens;
    }

    return usage.total_tokens > 0 ? usage : null;
  }

  function subtractCodexUsage(current, previous) {
    if (previous === undefined) {
      return current;
    }

    return Object.fromEntries(
      CODEX_USAGE_FIELDS.map((field) => [field, Math.max(0, current[field] - previous[field])]),
    );
  }

  function codexEventKey(event, usage, model) {
    return fingerprint([
      event?.timestamp ?? "",
      model ?? "",
      ...CODEX_USAGE_FIELDS.map((field) => usage[field]),
    ]);
  }

  function normalizeClaudeEvent(event, sourceKey) {
    const envelope = event?.message?.usage
      ? event
      : event?.data?.message?.message?.usage
        ? event.data.message
        : null;
    const message = envelope?.message;
    const usage = message?.usage;
    if (usage === null || typeof usage !== "object") {
      return null;
    }

    const total = TOKEN_FIELDS.reduce((sum, field) => sum + safeInteger(usage[field]), 0);
    if (total === 0) {
      return null;
    }

    const rawMessageId = typeof message.id === "string" && message.id.length > 0
      ? message.id
      : sourceKey;
    if (typeof rawMessageId !== "string" || rawMessageId.length === 0) {
      return null;
    }

    const requestId = envelope.requestId ?? envelope.request_id;
    return {
      messageId: fingerprint([rawMessageId]),
      requestId: fingerprint([
        typeof requestId === "string" && requestId.length > 0 ? requestId : "",
      ]),
      isSidechain: (envelope.isSidechain ?? envelope.is_sidechain) === true,
      timestamp: envelope.timestamp,
      total,
    };
  }

  function shouldReplaceClaude(candidate, existing) {
    if (candidate.isSidechain !== existing.isSidechain) {
      return existing.isSidechain;
    }

    return candidate.total > existing.total;
  }

  function rememberClaudeIndex(entry, index) {
    const exactKey = `${entry.messageId}\0${entry.requestId}`;
    assertCapacity(claudeExactIndexes, exactKey, recordLimit, "Claude request keys");
    claudeExactIndexes.set(exactKey, index);
    assertCapacity(claudeMessageIndexes, entry.messageId, recordLimit, "Claude message keys");
    const indexes = claudeMessageIndexes.get(entry.messageId) ?? [];
    if (!indexes.includes(index)) {
      indexes.push(index);
      claudeMessageIndexes.set(entry.messageId, indexes);
    }
  }

  return Object.freeze({
    ingestCodex(filePath, event, { count = true, model = null } = {}) {
      const info = event?.payload?.info;
      const totalUsage = normalizeCodexUsage(info?.total_token_usage);
      const lastUsage = normalizeCodexUsage(info?.last_token_usage);
      const previous = codexTotals.get(filePath);
      const usage = lastUsage ?? (totalUsage === null ? null : subtractCodexUsage(totalUsage, previous));

      if (totalUsage !== null) {
        assertCapacity(codexTotals, filePath, recordLimit, "Codex session files");
        codexTotals.set(filePath, totalUsage);
      }
      if (usage === null || usage.total_tokens === 0 || !count) {
        return;
      }

      const key = codexEventKey(event, usage, model);
      if (seenCodexEvents.has(key)) {
        return;
      }
      assertCapacity(seenCodexEvents, key, recordLimit, "Codex usage events");
      seenCodexEvents.add(key);
      codexEvents += 1;
      addCodex(event.timestamp, usage.total_tokens);
    },

    ingestClaude(event, sourceKey) {
      const entry = normalizeClaudeEvent(event, sourceKey);
      if (entry === null) {
        return;
      }

      const exactKey = `${entry.messageId}\0${entry.requestId}`;
      let existingIndex = claudeExactIndexes.get(exactKey);
      if (existingIndex === undefined) {
        const candidateIndexes = claudeMessageIndexes.get(entry.messageId) ?? [];
        existingIndex = candidateIndexes.find(
          (index) => entry.isSidechain || claudeEntries[index]?.isSidechain === true,
        );
      }

      if (existingIndex === undefined) {
        if (claudeEntries.length >= recordLimit) {
          throw new RangeError("Claude usage entries exceeded the safe in-memory limit");
        }
        const index = claudeEntries.length;
        claudeEntries.push(entry);
        rememberClaudeIndex(entry, index);
      } else if (shouldReplaceClaude(entry, claudeEntries[existingIndex])) {
        claudeEntries[existingIndex] = entry;
        rememberClaudeIndex(entry, existingIndex);
      }
    },

    snapshot() {
      let totalTokens = codexTotalTokens;
      const monthly = new Map(codexMonthly);
      for (const entry of claudeEntries) {
        totalTokens += entry.total;
        const key = monthKey(entry.timestamp);
        if (key !== null && monthly.has(key)) {
          monthly.set(key, monthly.get(key) + entry.total);
        }
      }

      return Object.freeze({
        totalTokens,
        activity: Object.freeze(monthKeys.map((key) => monthly.get(key))),
        periodEnd: monthKeys.at(-1),
        evidence: Object.freeze({
          collector: "local",
          codexEvents,
          claudeMessages: claudeEntries.length,
        }),
      });
    },
  });
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function scanMatches(
  root,
  pattern,
  onMatch,
  { fixedStrings = true, maxRecordChars = MAX_SCANNER_RECORD_CHARS } = {},
) {
  if (!(await exists(root))) {
    return;
  }

  const scannerLimit = boundedLimit(
    maxRecordChars,
    MAX_SCANNER_RECORD_CHARS,
    "maxScannerRecordChars",
  );

  await new Promise((resolve, reject) => {
    const args = ["--json"];
    if (fixedStrings) {
      args.push("--fixed-strings");
    }
    args.push("--glob", "*.jsonl", pattern, root);
    const child = spawn(
      "rg",
      args,
      { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
    let stdoutBuffer = "";
    let stderr = "";
    let exceededRecordLimit = false;
    let callbackError = null;

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk) => {
      if (callbackError !== null || exceededRecordLimit) {
        return;
      }

      stdoutBuffer += chunk;
      let newlineIndex = stdoutBuffer.indexOf("\n");

      while (newlineIndex >= 0) {
        if (newlineIndex > scannerLimit) {
          exceededRecordLimit = true;
          child.kill();
          return;
        }
        const line = stdoutBuffer.slice(0, newlineIndex);
        stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
        newlineIndex = stdoutBuffer.indexOf("\n");

        let match;
        let event;
        try {
          match = JSON.parse(line);
          if (match.type !== "match") {
            continue;
          }
          event = JSON.parse(match.data.lines.text);
        } catch {
          // Partial or malformed local log entries are ignored without exposing their contents.
          continue;
        }

        try {
          onMatch(match.data.path.text, event, match.data.line_number);
        } catch (error) {
          callbackError = error;
          child.stdout.pause();
          child.kill();
          return;
        }
      }

      if (stdoutBuffer.length > scannerLimit) {
        exceededRecordLimit = true;
        child.kill();
      }
    });

    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4096) {
        stderr += chunk;
      }
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (callbackError !== null) {
        reject(callbackError);
      } else if (exceededRecordLimit) {
        reject(new RangeError("local usage scan exceeded the safe record-size limit"));
      } else if (code === 0 || code === 1) {
        resolve();
      } else {
        reject(new Error(`local usage scan failed with code ${code}: ${stderr.trim()}`));
      }
    });
  });
}

function replayParentId(event) {
  if (event?.type !== "session_meta") {
    return null;
  }

  const payload = event.payload;
  if (typeof payload?.forked_from_id === "string") {
    return payload.forked_from_id;
  }

  const parentThreadId = payload?.source?.subagent?.thread_spawn?.parent_thread_id;
  return typeof parentThreadId === "string" ? parentThreadId : null;
}

async function scanCodexRoots(roots, accumulator, { maxRecordChars, maxTrackedRecords }) {
  const seenSessionMetaPaths = new Set();
  const sessionPathsById = new Map();
  const replayParentIds = new Map();

  for (const root of roots) {
    await scanMatches(root, '"type":"session_meta"', (path, event) => {
      if (event?.type !== "session_meta" || seenSessionMetaPaths.has(path)) {
        return;
      }

      assertCapacity(
        seenSessionMetaPaths,
        path,
        maxTrackedRecords,
        "Codex session metadata files",
      );
      seenSessionMetaPaths.add(path);

      const sessionId = event?.payload?.id;
      if (typeof sessionId === "string" && sessionId.length > 0) {
        assertCapacity(sessionPathsById, sessionId, maxTrackedRecords, "Codex session ids");
        if (!sessionPathsById.has(sessionId)) {
          sessionPathsById.set(sessionId, path);
        }
      }

      const parentId = replayParentId(event);
      if (parentId !== null) {
        assertCapacity(replayParentIds, path, maxTrackedRecords, "Codex replay parents");
        replayParentIds.set(path, parentId);
      }
    }, { maxRecordChars });
  }

  const replayParentPaths = new Map();
  const referencedParentPaths = new Set();
  for (const [path, parentId] of replayParentIds) {
    const parentPath = sessionPathsById.get(parentId);
    if (parentPath === undefined || parentPath === path) {
      continue;
    }

    assertCapacity(replayParentPaths, path, maxTrackedRecords, "Codex replay files");
    replayParentPaths.set(path, parentPath);
    assertCapacity(
      referencedParentPaths,
      parentPath,
      maxTrackedRecords,
      "Codex replay parent files",
    );
    referencedParentPaths.add(parentPath);
  }

  const parentSequences = new Map();
  let replayReferenceEvents = 0;
  for (const root of roots) {
    await scanMatches(root, '"type":"token_count"', (path, event) => {
      if (
        !referencedParentPaths.has(path)
        || event?.type !== "event_msg"
        || event?.payload?.type !== "token_count"
      ) {
        return;
      }

      let sequence = parentSequences.get(path);
      if (sequence === undefined) {
        assertCapacity(parentSequences, path, maxTrackedRecords, "Codex replay sequences");
        sequence = [];
        parentSequences.set(path, sequence);
      }
      if (replayReferenceEvents >= maxTrackedRecords) {
        throw new RangeError("Codex replay events exceeded the safe in-memory limit");
      }
      sequence.push(codexReplayKey(event));
      replayReferenceEvents += 1;
    }, { maxRecordChars });
  }

  const replayStates = new Map();
  const currentModels = new Map();
  for (const root of roots) {
    await scanMatches(root, '"type":"(?:turn_context|token_count)"', (path, event) => {
      if (event?.type === "turn_context") {
        if (typeof event?.payload?.model === "string") {
          assertCapacity(currentModels, path, maxTrackedRecords, "Codex model states");
          currentModels.set(path, event.payload.model);
        }
        return;
      }
      if (event?.type !== "event_msg" || event?.payload?.type !== "token_count") {
        return;
      }

      const parsedModel = event?.payload?.model ?? event?.payload?.info?.model;
      if (typeof parsedModel === "string") {
        assertCapacity(currentModels, path, maxTrackedRecords, "Codex model states");
        currentModels.set(path, parsedModel);
      }
      const model = currentModels.get(path) ?? "gpt-5";

      const parentPath = replayParentPaths.get(path);
      const parentSequence = parentSequences.get(parentPath);
      if (parentSequence === undefined || parentSequence.length === 0) {
        accumulator.ingestCodex(path, event, { model });
        return;
      }

      let state = replayStates.get(path);
      if (state === undefined) {
        assertCapacity(replayStates, path, maxTrackedRecords, "Codex replay states");
        state = { index: 0, matching: true };
        replayStates.set(path, state);
      }

      let count = true;
      if (
        state.matching
        && state.index < parentSequence.length
        && codexReplayKey(event) === parentSequence[state.index]
      ) {
        state.index += 1;
        count = false;
      } else {
        state.matching = false;
      }

      accumulator.ingestCodex(path, event, { count, model });
    }, { fixedStrings: false, maxRecordChars });
  }
}

export async function collectLocalUsage({
  home = homedir(),
  now = new Date(),
  maxTrackedRecords = MAX_TRACKED_RECORDS,
  maxScannerRecordChars = MAX_SCANNER_RECORD_CHARS,
} = {}) {
  const recordLimit = boundedLimit(
    maxTrackedRecords,
    MAX_TRACKED_RECORDS,
    "maxTrackedRecords",
  );
  const scannerLimit = boundedLimit(
    maxScannerRecordChars,
    MAX_SCANNER_RECORD_CHARS,
    "maxScannerRecordChars",
  );
  const accumulator = createUsageAccumulator(now, { maxTrackedRecords: recordLimit });

  const scanOptions = { maxRecordChars: scannerLimit, maxTrackedRecords: recordLimit };
  await scanCodexRoots([
    join(home, ".codex", "sessions"),
    join(home, ".codex", "archived_sessions"),
  ], accumulator, scanOptions);
  await scanMatches(
    join(home, ".claude", "projects"),
    '"usage":{',
    (path, event, lineNumber) => accumulator.ingestClaude(event, `${path}:${lineNumber}`),
    { maxRecordChars: scannerLimit },
  );

  return accumulator.snapshot();
}
