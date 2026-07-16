#!/usr/bin/env node

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { validateSnapshot } from "./domain.mjs";
import { resolveAuthenticatedGithubLogin } from "./github-identity.mjs";
import { readJsonRegularFile, writeUtf8Atomically } from "./safe-file.mjs";

const MAX_INPUT_BYTES = 16 * 1024;
const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const snapshotPath = join(projectRoot, "data", "activity.json");
const examplePath = join(projectRoot, "data", "activity.example.json");

async function readSnapshotSeed() {
  try {
    return await readJsonRegularFile(snapshotPath, { maxBytes: MAX_INPUT_BYTES });
  } catch (error) {
    if (!(error instanceof Error) || error.code !== "ENOENT") {
      throw error;
    }

    return readJsonRegularFile(examplePath, { maxBytes: MAX_INPUT_BYTES });
  }
}

if (process.argv.length > 2) {
  console.error("This identity sync accepts no command-line values.");
  process.exitCode = 1;
} else {
  try {
    const [snapshot, githubLogin] = await Promise.all([
      readSnapshotSeed(),
      resolveAuthenticatedGithubLogin(),
    ]);
    const updatedSnapshot = validateSnapshot({ ...snapshot, githubLogin });
    const serialized = `${JSON.stringify(updatedSnapshot, null, 2)}\n`;

    await writeUtf8Atomically(snapshotPath, serialized, { mode: 0o600 });
    console.log(`Synced authenticated GitHub login: ${githubLogin}`);
  } catch {
    console.error("GitHub login sync failed. Confirm that gh is installed and authenticated.");
    process.exitCode = 1;
  }
}
