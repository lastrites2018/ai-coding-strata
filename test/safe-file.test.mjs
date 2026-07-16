import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readJsonRegularFile, writeUtf8Atomically } from "../src/safe-file.mjs";

test("rejects symbolic-link JSON inputs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-input-link-"));
  const target = join(directory, "target.json");
  const linked = join(directory, "linked.json");
  await writeFile(target, "{}", "utf8");
  await symlink(target, linked);

  await assert.rejects(
    () => readJsonRegularFile(linked, { maxBytes: 1024 }),
    /non-symbolic-link/,
  );
});

test("replaces a private file with owner-only permissions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-private-"));
  const path = join(directory, "activity.json");
  await writeFile(path, "old", { mode: 0o644 });

  await writeUtf8Atomically(path, "new", { mode: 0o600 });

  if (process.platform !== "win32") {
    const metadata = await stat(path);
    assert.equal(metadata.mode & 0o777, 0o600);
  }
});

test("rejects invalid file modes before writing", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-mode-"));
  await assert.rejects(
    () => writeUtf8Atomically(join(directory, "file"), "value", { mode: 0o1000 }),
    /file mode/,
  );
});
