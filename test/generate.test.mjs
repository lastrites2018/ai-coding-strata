import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { generateCard } from "../src/generate.mjs";

const snapshot = {
  version: 3,
  githubLogin: "octocat",
  totalTokens: 12_438_921_040,
  periodEnd: "2026-07",
  asOfDate: "2026-07-19",
  activity: [2, 5, 8, 13, 21, 34, 27, 19, 11, 7, 4, 1],
};

test("writes a generated SVG", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-card-"));
  const inputPath = join(directory, "activity.json");
  const outputPath = join(directory, "card.svg");
  const previousAssetPath = join(directory, "card-000000000000.svg");
  await writeFile(inputPath, JSON.stringify(snapshot));
  await writeFile(previousAssetPath, "previous-card");

  const result = await generateCard({ inputPath, outputPath });
  const output = await readFile(outputPath, "utf8");

  assert.equal(result.milestone, "12.4B");
  assert.equal(result.githubLogin, "octocat");
  assert.match(result.cacheKey, /^[a-f0-9]{12}$/);
  assert.equal(result.assetName, `card-${result.cacheKey}.svg`);
  assert.match(output, /^<svg/);
  assert.equal(await readFile(result.assetPath, "utf8"), output);
  assert.equal(await readFile(previousAssetPath, "utf8"), "previous-card");
});

test("keeps the previous output when validation fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-card-"));
  const inputPath = join(directory, "activity.json");
  const outputPath = join(directory, "card.svg");
  await writeFile(inputPath, JSON.stringify({ ...snapshot, githubLogin: "<script>" }));
  await writeFile(outputPath, "previous-safe-output");

  await assert.rejects(() => generateCard({ inputPath, outputPath }), /GitHub-compatible/);
  assert.equal(await readFile(outputPath, "utf8"), "previous-safe-output");
});

test("refuses a symbolic-link input", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-card-"));
  const realInputPath = join(directory, "real.json");
  const linkedInputPath = join(directory, "linked.json");
  const outputPath = join(directory, "card.svg");
  await writeFile(realInputPath, JSON.stringify(snapshot));
  await symlink(realInputPath, linkedInputPath);

  await assert.rejects(() => generateCard({ inputPath: linkedInputPath, outputPath }));
});
