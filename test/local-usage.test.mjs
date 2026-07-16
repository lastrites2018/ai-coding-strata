import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  collectLocalUsage,
  createUsageAccumulator,
} from "../src/local-usage.mjs";
import { recentMonthKeys } from "../src/usage-window.mjs";

test("creates twelve ordered UTC month buckets", () => {
  assert.deepEqual(recentMonthKeys(new Date("2026-07-16T00:00:00Z")), [
    "2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01",
    "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07",
  ]);
});

test("counts Codex cumulative totals as deltas and ignores duplicates", () => {
  const accumulator = createUsageAccumulator(new Date("2026-07-16T00:00:00Z"));
  const event = (total) => ({
    timestamp: "2026-07-01T00:00:00Z",
    payload: { info: { total_token_usage: { total_tokens: total } } },
  });

  accumulator.ingestCodex("session.jsonl", event(100));
  accumulator.ingestCodex("session.jsonl", event(100));
  accumulator.ingestCodex("session.jsonl", event(175));

  const result = accumulator.snapshot();
  assert.equal(result.totalTokens, 175);
  assert.equal(result.activity.at(-1), 175);
  assert.equal(result.periodEnd, "2026-07");
  assert.equal(result.evidence.codexEvents, 2);
  assert.equal(result.evidence.collector, "local");
});

test("fails closed when the Codex event limit is exceeded", () => {
  const accumulator = createUsageAccumulator(
    new Date("2026-07-16T00:00:00Z"),
    { maxTrackedRecords: 1 },
  );
  const event = (timestamp, total) => ({
    timestamp,
    payload: { info: { last_token_usage: { total_tokens: total } } },
  });

  accumulator.ingestCodex("session.jsonl", event("2026-07-01T00:00:00Z", 10));
  assert.throws(
    () => accumulator.ingestCodex("session.jsonl", event("2026-07-01T00:01:00Z", 20)),
    /safe in-memory limit/,
  );
});

test("prefers Codex last-token usage and deduplicates copied events", () => {
  const accumulator = createUsageAccumulator(new Date("2026-07-16T00:00:00Z"));
  const event = (timestamp, total, last = total) => ({
    timestamp,
    payload: {
      info: {
        last_token_usage: { input_tokens: last, output_tokens: 0, total_tokens: last },
        total_token_usage: { input_tokens: total, output_tokens: 0, total_tokens: total },
      },
    },
  });

  accumulator.ingestCodex("parent.jsonl", event("2026-07-01T00:00:00Z", 100));
  accumulator.ingestCodex("fork.jsonl", event("2026-07-01T00:00:00Z", 100));
  accumulator.ingestCodex("parent.jsonl", event("2026-07-01T00:01:00Z", 150, 50));

  const result = accumulator.snapshot();
  assert.equal(result.totalTokens, 150);
  assert.equal(result.evidence.codexEvents, 2);
});

test("deduplicates streamed Claude messages and includes cache tokens", () => {
  const accumulator = createUsageAccumulator(new Date("2026-07-16T00:00:00Z"));
  const event = {
    timestamp: "2026-06-30T00:00:00Z",
    message: {
      id: "msg_1",
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        cache_creation_input_tokens: 20,
        cache_read_input_tokens: 30,
      },
    },
  };

  accumulator.ingestClaude(event);
  accumulator.ingestClaude(event);

  const result = accumulator.snapshot();
  assert.equal(result.totalTokens, 65);
  assert.equal(result.activity.at(-2), 65);
  assert.equal(result.evidence.claudeMessages, 1);
});

test("keeps parent Claude messages when sidechains replay them", () => {
  const accumulator = createUsageAccumulator(new Date("2026-07-16T00:00:00Z"));
  const event = ({ id, requestId, isSidechain = false, cacheRead }) => ({
    timestamp: "2026-07-01T00:00:00Z",
    requestId,
    isSidechain,
    message: {
      id,
      usage: {
        input_tokens: 0,
        output_tokens: 10,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: cacheRead,
      },
    },
  });

  accumulator.ingestClaude(event({ id: "msg_parent", requestId: "req_parent", cacheRead: 20 }));
  accumulator.ingestClaude(event({
    id: "msg_parent",
    requestId: "req_replay",
    isSidechain: true,
    cacheRead: 20_000,
  }));
  accumulator.ingestClaude(event({ id: "msg_answer", requestId: "req_answer", cacheRead: 30 }));

  const result = accumulator.snapshot();
  assert.equal(result.totalTokens, 70);
  assert.equal(result.evidence.claudeMessages, 2);
});

test("reads Claude agent-progress usage envelopes", () => {
  const accumulator = createUsageAccumulator(new Date("2026-07-16T00:00:00Z"));
  accumulator.ingestClaude({
    data: {
      message: {
        timestamp: "2026-07-01T00:00:00Z",
        requestId: "req_agent",
        message: {
          id: "msg_agent",
          usage: {
            input_tokens: 2,
            output_tokens: 3,
            cache_creation_input_tokens: 5,
            cache_read_input_tokens: 7,
          },
        },
      },
    },
  });

  assert.equal(accumulator.snapshot().totalTokens, 17);
});

test("skips multi-second and nested Codex replay prefixes across active and archived sessions", async () => {
  const home = await mkdtemp(join(tmpdir(), "strata-usage-"));
  const sessions = join(home, ".codex", "sessions");
  const archived = join(home, ".codex", "archived_sessions");
  await mkdir(sessions, { recursive: true });
  await mkdir(archived, { recursive: true });

  const tokenEvent = (timestamp, last, total = last) => JSON.stringify({
    timestamp,
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        last_token_usage: { input_tokens: last, output_tokens: 0, total_tokens: last },
        total_token_usage: { input_tokens: total, output_tokens: 0, total_tokens: total },
      },
    },
  });
  const sessionMeta = (id, parentId = null) => JSON.stringify({
    timestamp: "2026-07-01T00:00:00Z",
    type: "session_meta",
    payload: {
      id,
      ...(parentId === null ? {} : { forked_from_id: parentId }),
    },
  });
  const parentId = "parent-session";
  const forkId = "fork-session";
  const nestedId = "nested-session";

  await writeFile(join(archived, "parent.jsonl"), [
    sessionMeta(parentId),
    tokenEvent("2026-07-01T00:00:00Z", 100, 100),
    tokenEvent("2026-07-01T00:00:04Z", 50, 150),
  ].join("\n"));
  await writeFile(join(sessions, "fork.jsonl"), [
    sessionMeta(forkId, parentId),
    sessionMeta(parentId),
    tokenEvent("2026-07-02T00:00:00Z", 100, 100),
    tokenEvent("2026-07-02T00:00:09Z", 50, 150),
    tokenEvent("2026-07-02T00:00:20Z", 30, 30),
  ].join("\n"));
  await writeFile(join(sessions, "nested.jsonl"), [
    sessionMeta(nestedId, forkId),
    sessionMeta(forkId, parentId),
    tokenEvent("2026-07-03T00:00:00Z", 100, 100),
    tokenEvent("2026-07-03T00:00:12Z", 50, 150),
    tokenEvent("2026-07-03T00:00:30Z", 30, 30),
    tokenEvent("2026-07-03T00:01:00Z", 20, 20),
  ].join("\n"));

  const result = await collectLocalUsage({ home, now: new Date("2026-07-16T00:00:00Z") });
  assert.equal(result.totalTokens, 200);
  assert.equal(result.evidence.codexEvents, 4);
});

test("counts a fork's first event when it does not match parent history", async () => {
  const home = await mkdtemp(join(tmpdir(), "strata-own-fork-"));
  const sessions = join(home, ".codex", "sessions");
  await mkdir(sessions, { recursive: true });

  const tokenEvent = (last) => JSON.stringify({
    timestamp: "2026-07-01T00:00:00Z",
    type: "event_msg",
    payload: {
      type: "token_count",
      info: { last_token_usage: { total_tokens: last } },
    },
  });
  await writeFile(join(sessions, "parent.jsonl"), [
    JSON.stringify({
      timestamp: "2026-07-01T00:00:00Z",
      type: "session_meta",
      payload: { id: "parent" },
    }),
    tokenEvent(100),
  ].join("\n"));
  await writeFile(join(sessions, "fork.jsonl"), [
    JSON.stringify({
      timestamp: "2026-07-01T00:00:00Z",
      type: "session_meta",
      payload: { id: "fork", forked_from_id: "parent" },
    }),
    tokenEvent(77),
  ].join("\n"));

  const result = await collectLocalUsage({ home, now: new Date("2026-07-16T00:00:00Z") });
  assert.equal(result.totalTokens, 177);
  assert.equal(result.evidence.codexEvents, 2);
});

test("resolves legacy subagent parent metadata when removing replay prefixes", async () => {
  const home = await mkdtemp(join(tmpdir(), "strata-legacy-parent-"));
  const sessions = join(home, ".codex", "sessions");
  await mkdir(sessions, { recursive: true });

  const tokenEvent = (timestamp, last, total = last) => JSON.stringify({
    timestamp,
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        last_token_usage: { total_tokens: last },
        total_token_usage: { total_tokens: total },
      },
    },
  });
  await writeFile(join(sessions, "parent.jsonl"), [
    JSON.stringify({ type: "session_meta", payload: { id: "parent" } }),
    tokenEvent("2026-07-01T00:00:00Z", 100),
  ].join("\n"));
  await writeFile(join(sessions, "legacy-child.jsonl"), [
    JSON.stringify({
      type: "session_meta",
      payload: {
        id: "legacy-child",
        source: {
          subagent: {
            thread_spawn: { parent_thread_id: "parent" },
          },
        },
      },
    }),
    tokenEvent("2026-07-02T00:00:00Z", 100),
    tokenEvent("2026-07-02T00:01:00Z", 25, 25),
  ].join("\n"));

  const result = await collectLocalUsage({ home, now: new Date("2026-07-16T00:00:00Z") });
  assert.equal(result.totalTokens, 125);
  assert.equal(result.evidence.codexEvents, 2);
});

test("propagates accumulator capacity failures from the scanner", async () => {
  const home = await mkdtemp(join(tmpdir(), "strata-capacity-"));
  const sessions = join(home, ".codex", "sessions");
  await mkdir(sessions, { recursive: true });
  const tokenEvent = (timestamp, total) => JSON.stringify({
    timestamp,
    type: "event_msg",
    payload: {
      type: "token_count",
      info: { last_token_usage: { total_tokens: total } },
    },
  });
  await writeFile(join(sessions, "session.jsonl"), [
    JSON.stringify({ type: "session_meta", payload: { id: "session" } }),
    tokenEvent("2026-07-01T00:00:00Z", 10),
    tokenEvent("2026-07-01T00:01:00Z", 20),
  ].join("\n"));

  await assert.rejects(
    () => collectLocalUsage({
      home,
      now: new Date("2026-07-16T00:00:00Z"),
      maxTrackedRecords: 1,
    }),
    /safe in-memory limit/,
  );
});

test("fails closed when a scanner record exceeds its size limit", async () => {
  const home = await mkdtemp(join(tmpdir(), "strata-large-record-"));
  const projects = join(home, ".claude", "projects");
  await mkdir(projects, { recursive: true });
  await writeFile(join(projects, "large.jsonl"), JSON.stringify({
    timestamp: "2026-07-01T00:00:00Z",
    padding: "x".repeat(4_096),
    message: {
      id: "message",
      usage: { input_tokens: 1 },
    },
  }));

  await assert.rejects(
    () => collectLocalUsage({
      home,
      now: new Date("2026-07-16T00:00:00Z"),
      maxScannerRecordChars: 512,
    }),
    /safe record-size limit/,
  );
});
