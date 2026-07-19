import test from "node:test";
import assert from "node:assert/strict";

import {
  deriveCardModel,
  formatMilestone,
  quantizeActivity,
  validateGithubLogin,
  validateSnapshot,
} from "../src/domain.mjs";

const validSnapshot = Object.freeze({
  version: 3,
  githubLogin: "octocat",
  totalTokens: 12_438_921_040,
  periodEnd: "2026-07",
  asOfDate: "2026-07-19",
  activity: Object.freeze([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
  ]),
});

test("validates and copies the allowed aggregate snapshot", () => {
  const result = validateSnapshot(validSnapshot);
  assert.deepEqual(result, validSnapshot);
  assert.notEqual(result.activity, validSnapshot.activity);
  assert.equal(Object.isFrozen(result.activity), true);
});

test("rejects unknown fields and markup-shaped GitHub logins", () => {
  assert.throws(
    () => validateSnapshot({ ...validSnapshot, prompt: "secret" }),
    /unknown fields/,
  );
  assert.throws(
    () => validateSnapshot({ ...validSnapshot, githubLogin: "<script>" }),
    /GitHub-compatible/,
  );
});

test("validates GitHub login values independently from rendering", () => {
  assert.equal(validateGithubLogin("lastrites2018"), "lastrites2018");
  assert.throws(() => validateGithubLogin("bad/login"), /GitHub-compatible/);
});

test("requires exactly twelve bounded integer buckets", () => {
  assert.throws(
    () => validateSnapshot({ ...validSnapshot, activity: [1, 2] }),
    /exactly 12/,
  );
  assert.throws(
    () => validateSnapshot({ ...validSnapshot, activity: [...validSnapshot.activity.slice(0, 11), -1] }),
    /non-negative safe integer/,
  );
});

test("requires monthly and daily anchors for version 3 snapshots", () => {
  assert.throws(
    () => validateSnapshot({ ...validSnapshot, periodEnd: "2026-13" }),
    /YYYY-MM/,
  );
  assert.throws(
    () => validateSnapshot({ ...validSnapshot, asOfDate: "2026-02-31" }),
    /real calendar date/,
  );
});

test("continues to read version 1 and 2 snapshots during migration", () => {
  const {
    periodEnd: _,
    asOfDate: __,
    ...legacy
  } = validSnapshot;
  const version1 = validateSnapshot({ ...legacy, version: 1 });
  const version2 = validateSnapshot({ ...legacy, version: 2, periodEnd: "2026-07" });

  assert.equal(version1.version, 1);
  assert.equal(Object.hasOwn(version1, "periodEnd"), false);
  assert.equal(version2.version, 2);
  assert.equal(Object.hasOwn(version2, "asOfDate"), false);
});

test("derives the public milestone instead of exposing the exact total", () => {
  assert.equal(formatMilestone(12_438_921_040), "12.4B");
  assert.equal(formatMilestone(999), "999");
  assert.equal(formatMilestone(0), "0");
});

test("quantizes activity into coarse zero-to-six levels", () => {
  const levels = quantizeActivity(validSnapshot.activity);
  assert.equal(levels.length, 12);
  assert.equal(Math.max(...levels), 6);
  assert.equal(Math.min(...levels) >= 0, true);
});

test("derives the same immutable model for the same input", () => {
  const first = deriveCardModel(validSnapshot);
  const second = deriveCardModel(validSnapshot);
  assert.deepEqual(first, second);
  assert.equal(Object.isFrozen(first.levels), true);
  assert.equal(Object.isFrozen(first.notches), true);
  assert.equal(first.asOfDate, "2026-07-19");
  assert.equal(Object.hasOwn(first, "activeBuckets"), false);
});

test("does not encode exact private counts when the public model is unchanged", () => {
  const first = deriveCardModel(validSnapshot);
  const second = deriveCardModel({
    ...validSnapshot,
    totalTokens: validSnapshot.totalTokens + 1,
    activity: validSnapshot.activity.map((value) => value * 2),
  });

  assert.deepEqual(second, first);
});
