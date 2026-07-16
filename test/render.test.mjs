import test from "node:test";
import assert from "node:assert/strict";

import { deriveCardModel } from "../src/domain.mjs";
import { renderCard } from "../src/render.mjs";

const snapshot = {
  version: 2,
  githubLogin: "octocat",
  totalTokens: 12_438_921_040,
  periodEnd: "2026-07",
  activity: [2, 5, 8, 13, 21, 34, 27, 19, 11, 7, 4, 1],
};

test("renders a deterministic standalone SVG", () => {
  const model = deriveCardModel(snapshot);
  const first = renderCard(model);
  const second = renderCard(model);

  assert.equal(first, second);
  assert.match(first, /^<svg xmlns=/);
  assert.match(first, /<title[^>]*>octocat AI coding strata, 12\.4B tokens<\/title>/);
  assert.match(first, />12.4B<\/text>/);
  assert.match(first, />@octocat<\/text>/);
  assert.match(first, />ROLLING 12M · UPDATED 2026.07<\/text>/);
  assert.match(first, />STRATA SIGNATURE<\/text>/);
  assert.equal(first.includes("PRACTICE"), false);
});

test("does not embed the private exact total or active content", () => {
  const svg = renderCard(deriveCardModel(snapshot));

  assert.equal(svg.includes(String(snapshot.totalTokens)), false);
  assert.doesNotMatch(svg, /<script|<foreignObject|\shref=|\son[a-z]+=/i);
  assert.equal(Buffer.byteLength(svg, "utf8") < 100_000, true);
});

test("changes the strata geometry when activity changes", () => {
  const first = renderCard(deriveCardModel(snapshot));
  const second = renderCard(
    deriveCardModel({
      ...snapshot,
      activity: [...snapshot.activity.slice(0, 11), Math.max(...snapshot.activity)],
    }),
  );

  assert.notEqual(first, second);
});
