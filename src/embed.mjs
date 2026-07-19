import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { validateGithubLogin } from "./domain.mjs";
import { writeUtf8Atomically } from "./safe-file.mjs";

const CACHE_KEY_PATTERN = /^[a-f0-9]{12}$/;
const PREVIEW_START = "<!-- ai-coding-strata-preview:start -->";
const PREVIEW_END = "<!-- ai-coding-strata-preview:end -->";
const PREVIEW_PATTERN = new RegExp(
  `${PREVIEW_START}\\n[\\s\\S]*?\\n${PREVIEW_END}`,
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

export function createProfileMarkdown({ githubLogin, cacheKey }) {
  const login = validateGithubLogin(githubLogin);
  const version = validateCacheKey(cacheKey);
  const repositoryUrl = `https://github.com/${login}/ai-coding-strata`;
  const cardUrl = `https://raw.githubusercontent.com/${login}/ai-coding-strata/main/public/card.svg?v=${version}`;

  return `[![AI coding strata](${cardUrl})](${repositoryUrl})`;
}

export function updateReadmePreview(source, cacheKey) {
  if (typeof source !== "string") {
    throw new TypeError("README source must be a string");
  }

  const version = validateCacheKey(cacheKey);
  if (!PREVIEW_PATTERN.test(source)) {
    throw new TypeError("README must contain the AI coding strata preview markers");
  }

  const preview = [
    PREVIEW_START,
    `![AI coding strata](./public/card.svg?v=${version})`,
    PREVIEW_END,
  ].join("\n");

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

  await writeUtf8Atomically(readmePath, nextReadme);
  await writeUtf8Atomically(snippetPath, `${profileMarkdown}\n`);

  return Object.freeze({
    cacheKey,
    profileMarkdown,
    readmePath,
    snippetPath,
  });
}
