#!/usr/bin/env node

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { validateSnapshot } from "./domain.mjs";
import { collectLocalUsage } from "./local-usage.mjs";
import { readJsonRegularFile, writeUtf8Atomically } from "./safe-file.mjs";
import { koreanDateKey } from "./date.mjs";

const MAX_INPUT_BYTES = 16 * 1024;
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const snapshotPath = join(projectRoot, "data", "activity.json");

try {
  if (process.argv.length > 2) {
    throw new TypeError("the local usage collector accepts no command-line options");
  }

  const existing = await readJsonRegularFile(snapshotPath, { maxBytes: MAX_INPUT_BYTES });
  const now = new Date();
  const usage = await collectLocalUsage({ now });
  const updated = validateSnapshot({
    version: 3,
    githubLogin: existing.githubLogin,
    totalTokens: usage.totalTokens,
    activity: usage.activity,
    periodEnd: usage.periodEnd,
    asOfDate: koreanDateKey(now),
  });

  await writeUtf8Atomically(snapshotPath, `${JSON.stringify(updated, null, 2)}\n`, {
    mode: 0o600,
  });
  console.log(`Collected ${usage.totalTokens} tokens with the built-in local collector.`);
} catch (error) {
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`Usage collection failed: ${message}`);
  process.exitCode = 1;
}
