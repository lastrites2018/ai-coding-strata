#!/usr/bin/env node

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { syncEmbedArtifacts } from "./embed.mjs";
import { generateCard } from "./generate.mjs";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const inputPath = join(projectRoot, "data", "activity.json");
const outputPath = join(projectRoot, "public", "card.svg");
const readmePath = join(projectRoot, "README.md");
const snippetPath = join(projectRoot, "public", "profile-snippet.md");

if (process.argv.length > 2) {
  console.error("This generator accepts no command-line paths. Edit data/activity.json instead.");
  process.exitCode = 1;
} else {
  try {
    const result = await generateCard({ inputPath, outputPath });
    await syncEmbedArtifacts({
      readmePath,
      snippetPath,
      githubLogin: result.githubLogin,
      cacheKey: result.cacheKey,
    });
    console.log(`Generated ${result.milestone} card (${result.bytes} bytes)`);
    console.log(`Updated immutable ${result.assetName} preview and profile Markdown snippet`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`Card generation failed: ${message}`);
    process.exitCode = 1;
  }
}
