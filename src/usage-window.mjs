const PERIOD_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])$/;

export function assertTokenCount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${field} must be a non-negative safe integer`);
  }

  return value;
}

function addTokenCounts(left, right, field) {
  const total = left + right;
  return assertTokenCount(total, field);
}

export function recentMonthKeys(now = new Date(), count = 12) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError("now must be a valid Date");
  }
  if (!Number.isInteger(count) || count <= 0) {
    throw new TypeError("count must be a positive integer");
  }

  const keys = [];
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - offset, 1));
    keys.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  return Object.freeze(keys);
}

export function combineUsageReports(reports, { now = new Date(), evidence } = {}) {
  if (!Array.isArray(reports) || reports.length === 0) {
    throw new TypeError("reports must contain at least one usage report");
  }

  const monthKeys = recentMonthKeys(now);
  const monthly = new Map(monthKeys.map((key) => [key, 0]));
  let totalTokens = 0;

  reports.forEach((report, reportIndex) => {
    if (report === null || typeof report !== "object" || !(report.monthly instanceof Map)) {
      throw new TypeError(`reports[${reportIndex}] must contain a monthly Map`);
    }

    totalTokens = addTokenCounts(
      totalTokens,
      assertTokenCount(report.totalTokens, `reports[${reportIndex}].totalTokens`),
      "combined totalTokens",
    );

    for (const [period, value] of report.monthly) {
      if (!PERIOD_PATTERN.test(period)) {
        throw new TypeError(`reports[${reportIndex}] contains an invalid month`);
      }
      const tokens = assertTokenCount(value, `reports[${reportIndex}].monthly[${period}]`);
      if (monthly.has(period)) {
        monthly.set(period, addTokenCounts(monthly.get(period), tokens, `activity[${period}]`));
      }
    }
  });

  return Object.freeze({
    totalTokens,
    activity: Object.freeze(monthKeys.map((key) => monthly.get(key))),
    periodEnd: monthKeys.at(-1),
    evidence: Object.freeze(evidence ?? {}),
  });
}
