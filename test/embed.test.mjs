import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createCardAssetName,
  createCardCacheKey,
  createProfileMarkdown,
  syncEmbedArtifacts,
  updateReadmePreview,
} from "../src/embed.mjs";

const cacheKey = "0123456789ab";
const readme = [
  "# Example",
  "",
  "<!-- ai-coding-strata-preview:start -->",
  "![AI coding strata](./public/card.svg)",
  "<!-- ai-coding-strata-preview:end -->",
  "",
  "Keep this section.",
  "",
].join("\n");

test("derives a deterministic compact cache key from SVG content", () => {
  assert.equal(createCardCacheKey("<svg>first</svg>"), "1c91bb0902b0");
  assert.equal(createCardCacheKey("<svg>first</svg>"), createCardCacheKey("<svg>first</svg>"));
  assert.notEqual(createCardCacheKey("<svg>first</svg>"), createCardCacheKey("<svg>second</svg>"));
});

test("turns the content key into an immutable asset path", () => {
  assert.equal(createCardAssetName(cacheKey), "card-0123456789ab.svg");
});

test("updates only the marked README preview", () => {
  const updated = updateReadmePreview(readme, cacheKey);

  assert.match(updated, /\.\/public\/card-0123456789ab\.svg/);
  assert.match(updated, /Keep this section\./);
});

test("updates a CRLF README preview without changing its line endings", () => {
  const crlfReadme = readme.replaceAll("\n", "\r\n");
  const expected = readme
    .replace("./public/card.svg", "./public/card-0123456789ab.svg")
    .replaceAll("\n", "\r\n");

  assert.equal(updateReadmePreview(crlfReadme, cacheKey), expected);
});

test("rejects a README without explicit preview markers", () => {
  assert.throws(
    () => updateReadmePreview("![AI coding strata](./public/card.svg)\n", cacheKey),
    /preview markers/,
  );
});

test("creates a content-addressed profile Markdown link", () => {
  assert.equal(
    createProfileMarkdown({ githubLogin: "octocat", cacheKey }),
    "[![AI coding strata](https://raw.githubusercontent.com/octocat/ai-coding-strata/main/public/card-0123456789ab.svg)](https://github.com/octocat/ai-coding-strata)",
  );
  assert.equal(createProfileMarkdown({ githubLogin: "octocat", cacheKey }).includes("?"), false);
});

test("writes the README preview and reusable profile snippet together", async () => {
  const directory = await mkdtemp(join(tmpdir(), "strata-embed-"));
  const readmePath = join(directory, "README.md");
  const snippetPath = join(directory, "public", "profile-snippet.md");
  await writeFile(readmePath, readme);

  await syncEmbedArtifacts({
    readmePath,
    snippetPath,
    githubLogin: "octocat",
    cacheKey,
  });

  assert.match(await readFile(readmePath, "utf8"), /card-0123456789ab\.svg/);
  assert.match(await readFile(snippetPath, "utf8"), /raw\.githubusercontent\.com\/octocat/);
});
