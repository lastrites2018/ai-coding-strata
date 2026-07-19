import { deriveCardModel } from "./domain.mjs";
import { createCardCacheKey } from "./embed.mjs";
import { renderCard } from "./render.mjs";
import { readJsonRegularFile, writeUtf8Atomically } from "./safe-file.mjs";

const MAX_INPUT_BYTES = 16 * 1024;

export async function generateCard({ inputPath, outputPath }) {
  const snapshot = await readJsonRegularFile(inputPath, { maxBytes: MAX_INPUT_BYTES });
  const model = deriveCardModel(snapshot);
  const svg = renderCard(model);
  await writeUtf8Atomically(outputPath, svg);

  return Object.freeze({
    bytes: Buffer.byteLength(svg, "utf8"),
    cacheKey: createCardCacheKey(svg),
    githubLogin: model.githubLogin,
    milestone: model.milestone,
    outputPath,
  });
}
