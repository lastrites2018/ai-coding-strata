import test from "node:test";
import assert from "node:assert/strict";

import { koreanDateKey, validateIsoDate } from "../src/date.mjs";
import { deriveCardModel } from "../src/domain.mjs";
import { deriveSeasonalTheme } from "../src/seasonal-theme.mjs";

function model(asOfDate) {
  return deriveCardModel({
    version: 3,
    githubLogin: "octocat",
    totalTokens: 12_438_921_040,
    periodEnd: asOfDate.slice(0, 7),
    asOfDate,
    activity: [2, 5, 8, 13, 21, 34, 27, 19, 11, 7, 4, 1],
  });
}

test("maps Korean seasons and four monthly phases", () => {
  assert.equal(deriveSeasonalTheme(model("2026-04-01")).season, "spring");
  assert.equal(deriveSeasonalTheme(model("2026-07-19")).main, "#0A9F76");
  assert.equal(deriveSeasonalTheme(model("2026-10-31")).main, "#EC652D");
  assert.equal(deriveSeasonalTheme(model("2026-12-08")).season, "winter");
  assert.equal(deriveSeasonalTheme(model("2026-12-08")).week, 2);
});

test("derives bounded deterministic variations from the public model", () => {
  const first = deriveSeasonalTheme(model("2026-07-19"));
  const second = deriveSeasonalTheme(model("2026-07-19"));

  assert.deepEqual(first, second);
  assert.equal(first.glintIndexes.length, 3);
  assert.equal(new Set(first.glintIndexes).size, first.glintIndexes.length);
  assert.equal(first.glintIndexes.every((index) => Number.isInteger(index)), true);
});

test("validates real dates and derives the Korean calendar day", () => {
  assert.equal(validateIsoDate("2026-07-19"), "2026-07-19");
  assert.throws(() => validateIsoDate("2026-02-31"), /real calendar date/);
  assert.equal(koreanDateKey(new Date("2026-07-18T15:30:00Z")), "2026-07-19");
});
