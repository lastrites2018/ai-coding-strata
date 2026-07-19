import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { validateGithubLogin } from "./domain.mjs";
import { writeUtf8Atomically } from "./safe-file.mjs";

const CACHE_KEY_PATTERN = /^[a-f0-9]{12}$/;
const PREVIEW_START = "<!-- ai-coding-strata-preview:start -->";
const PREVIEW_END = "<!-- ai-coding-strata-preview:end -->";
const PREVIEW_PATTERN = new RegExp(
  `${PREVIEW_START}(\\r?\\n)[\\s\\S]*?\\1${PREVIEW_END}`,
);

function validateCacheKey(value) {
  if (typeof value !== "string" || !CACHE_KEY_PATTERN.test(value)) {
    throw new TypeError("cacheKey must contain twelve lowercase hexadecimal characters");
  }

  return value;
}

export function createCardCacheKey(svg) {
  if (typeof svg !== "string" || svg.length === 0) {
    throw new TypeError("svg must be a non-empty string");
  }

  return createHash("sha256").update(svg).digest("hex").slice(0, 12);
}

export function createCardAssetName(cacheKey) {
  return `card-${validateCacheKey(cacheKey)}.svg`;
}

export function createProfileMarkdown({ githubLogin, cacheKey }) {
  const login = validateGithubLogin(githubLogin);
  const assetName = createCardAssetName(cacheKey);
  const repositoryUrl = `https://github.com/${login}/ai-coding-strata`;
  const cardUrl = `https://raw.githubusercontent.com/${login}/ai-coding-strata/main/public/${assetName}`;

  return `[![AI coding strata](${cardUrl})](${repositoryUrl})`;
}

export function updateReadmePreview(source, cacheKey) {
  if (typeof source !== "string") {
    throw new TypeError("README source must be a string");
  }

  const assetName = createCardAssetName(cacheKey);
  const match = PREVIEW_PATTERN.exec(source);
  if (!match) {
    throw new TypeError("README must contain the AI coding strata preview markers");
  }

  const lineEnding = match[1];
  const preview = [
    PREVIEW_START,
    `![AI coding strata](./public/${assetName})`,
    PREVIEW_END,
  ].join(lineEnding);

  return source.replace(PREVIEW_PATTERN, preview);
}

export async function syncEmbedArtifacts({
  readmePath,
  snippetPath,
  githubLogin,
  cacheKey,
}) {
  const readme = await readFile(readmePath, "utf8");
  const nextReadme = updateReadmePreview(readme, cacheKey);
  const profileMarkdown = createProfileMarkdown({ githubLogin, cacheKey });
  const assetName = createCardAssetName(cacheKey);

  await writeUtf8Atomically(readmePath, nextReadme);
  await writeUtf8Atomically(snippetPath, `${profileMarkdown}\n`);

  return Object.freeze({
    cacheKey,
    assetName,
    profileMarkdown,
    readmePath,
    snippetPath,
  });
}
