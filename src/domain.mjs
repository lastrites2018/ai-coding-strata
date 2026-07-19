import { createHash } from "node:crypto";

import { validateIsoDate } from "./date.mjs";

const LEGACY_SNAPSHOT_KEYS = new Set(["version", "githubLogin", "totalTokens", "activity"]);
const VERSION_2_SNAPSHOT_KEYS = new Set([...LEGACY_SNAPSHOT_KEYS, "periodEnd"]);
const VERSION_3_SNAPSHOT_KEYS = new Set([...VERSION_2_SNAPSHOT_KEYS, "asOfDate"]);
const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const PERIOD_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const BUCKET_COUNT = 12;
const MAX_COUNT = 9_000_000_000_000_000;
const QUANTIZATION_LEVELS = 6;

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertSafeCount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_COUNT) {
    throw new TypeError(`${field} must be a non-negative safe integer`);
  }
}

export function validateSnapshot(input) {
  if (!isPlainObject(input)) {
    throw new TypeError("snapshot must be a plain object");
  }

  if (input.version !== 1 && input.version !== 2 && input.version !== 3) {
    throw new TypeError("snapshot version must be 1, 2, or 3");
  }

  const allowedKeys = input.version === 1
    ? LEGACY_SNAPSHOT_KEYS
    : input.version === 2
      ? VERSION_2_SNAPSHOT_KEYS
      : VERSION_3_SNAPSHOT_KEYS;
  const keys = Object.keys(input);
  const unknownKeys = keys.filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length > 0) {
    throw new TypeError("snapshot contains unknown fields");
  }

  for (const requiredKey of allowedKeys) {
    if (!Object.hasOwn(input, requiredKey)) {
      throw new TypeError(`snapshot is missing ${requiredKey}`);
    }
  }

  validateGithubLogin(input.githubLogin);

  assertSafeCount(input.totalTokens, "totalTokens");

  if (!Array.isArray(input.activity) || input.activity.length !== BUCKET_COUNT) {
    throw new TypeError(`activity must contain exactly ${BUCKET_COUNT} buckets`);
  }

  input.activity.forEach((value, index) => {
    assertSafeCount(value, `activity[${index}]`);
  });

  if (input.version >= 2 && !PERIOD_PATTERN.test(input.periodEnd)) {
    throw new TypeError("periodEnd must use YYYY-MM");
  }
  if (input.version === 3) {
    validateIsoDate(input.asOfDate);
  }

  const snapshot = {
    version: input.version,
    githubLogin: input.githubLogin,
    totalTokens: input.totalTokens,
    activity: Object.freeze([...input.activity]),
  };
  if (input.version >= 2) {
    snapshot.periodEnd = input.periodEnd;
  }
  if (input.version === 3) {
    snapshot.asOfDate = input.asOfDate;
  }

  return Object.freeze(snapshot);
}

export function validateGithubLogin(value) {
  if (typeof value !== "string" || !OWNER_PATTERN.test(value)) {
    throw new TypeError("githubLogin must be a GitHub-compatible login with at most 39 characters");
  }

  return value;
}

export function formatMilestone(totalTokens) {
  assertSafeCount(totalTokens, "totalTokens");

  const units = [
    [1_000_000_000_000, "T"],
    [1_000_000_000, "B"],
    [1_000_000, "M"],
    [1_000, "K"],
  ];

  for (const [size, suffix] of units) {
    if (totalTokens >= size) {
      const compactValue = Math.floor((totalTokens / size) * 10) / 10;
      return `${compactValue.toFixed(compactValue >= 100 ? 0 : 1).replace(/\.0$/, "")}${suffix}`;
    }
  }

  return String(totalTokens);
}

export function quantizeActivity(activity) {
  if (!Array.isArray(activity) || activity.length !== BUCKET_COUNT) {
    throw new TypeError(`activity must contain exactly ${BUCKET_COUNT} buckets`);
  }

  activity.forEach((value, index) => assertSafeCount(value, `activity[${index}]`));
  const maximum = Math.max(...activity);

  if (maximum === 0) {
    return Object.freeze(activity.map(() => 0));
  }

  return Object.freeze(
    activity.map((value) => {
      if (value === 0) {
        return 0;
      }

      return Math.max(1, Math.ceil(Math.sqrt(value / maximum) * QUANTIZATION_LEVELS));
    }),
  );
}

export function deriveCardModel(input) {
  const snapshot = validateSnapshot(input);
  const levels = quantizeActivity(snapshot.activity);
  const milestone = formatMilestone(snapshot.totalTokens);
  const signature = createHash("sha256")
    .update(`${snapshot.version}|${snapshot.githubLogin}|${milestone}|${levels.join(",")}|${snapshot.periodEnd ?? ""}`)
    .digest();
  const notches = Object.freeze(
    levels.map((_, index) => signature[index] % 3),
  );

  return Object.freeze({
    githubLogin: snapshot.githubLogin,
    milestone,
    levels,
    notches,
    periodEnd: snapshot.periodEnd ?? null,
    asOfDate: snapshot.asOfDate ?? null,
  });
}
