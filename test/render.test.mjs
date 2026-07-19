import test from "node:test";
import assert from "node:assert/strict";

import { deriveCardModel } from "../src/domain.mjs";
import { renderCard } from "../src/render.mjs";

const snapshot = {
  version: 3,
  githubLogin: "octocat",
  totalTokens: 12_438_921_040,
  periodEnd: "2026-07",
  asOfDate: "2026-07-19",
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
  assert.match(first, />ROLLING 12M · UPDATED 2026.07.19<\/text>/);
  assert.match(first, />STRATA SIGNATURE<\/text>/);
  assert.match(first, /id="seasonal-strata-gradient"/);
  assert.match(first, /stop-color="#005E53"/);
  assert.match(first, /stop-color="#0A9F76"/);
  assert.equal(first.includes("ACTIVE STRATA"), false);
  assert.equal(first.includes("PRACTICE"), false);
});

test("keeps legacy snapshots deterministic without inventing a daily season", () => {
  const { asOfDate: _, ...version2 } = snapshot;
  const svg = renderCard(deriveCardModel({ ...version2, version: 2 }));

  assert.match(svg, />ROLLING 12M · UPDATED 2026.07<\/text>/);
  assert.equal(svg.includes("seasonal-strata-gradient"), false);
  assert.match(svg, /fill="#3a9bff"/);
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
