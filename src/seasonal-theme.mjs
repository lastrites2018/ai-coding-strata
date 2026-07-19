import { createHash } from "node:crypto";

import { validateIsoDate } from "./date.mjs";

const PALETTES = Object.freeze({
  spring: Object.freeze({
    depth: "#6D2E57",
    phases: Object.freeze(["#84415F", "#AE4F75", "#D15F8E", "#F06FA6"]),
    mist: "#FFD1E3",
    glint: "#B7E47C",
  }),
  summer: Object.freeze({
    depth: "#005E53",
    phases: Object.freeze(["#086557", "#087F65", "#0A9F76", "#11C98B"]),
    mist: "#4FE0FF",
    glint: "#D8FFF0",
  }),
  autumn: Object.freeze({
    depth: "#7A2F25",
    phases: Object.freeze(["#853A29", "#A74629", "#C9552A", "#EC652D"]),
    mist: "#FFC857",
    glint: "#FFE8C2",
  }),
  winter: Object.freeze({
    depth: "#273A86",
    phases: Object.freeze(["#304397", "#3854B8", "#4166D9", "#4C79FF"]),
    mist: "#BBD7FF",
    glint: "#F4F7FF",
  }),
});

const MIST_OPACITIES = Object.freeze([0.24, 0.42, 0.64, 0.9]);
const GLINT_OPACITIES = Object.freeze([0.2, 0.4, 0.68, 0.94]);
const GRADIENT_DIRECTIONS = Object.freeze([
  Object.freeze({ x1: 0, y1: 1, x2: 1, y2: 0 }),
  Object.freeze({ x1: 0, y1: 0, x2: 1, y2: 1 }),
  Object.freeze({ x1: 0.1, y1: 1, x2: 0.9, y2: 0 }),
  Object.freeze({ x1: 0.1, y1: 0, x2: 0.9, y2: 1 }),
]);
const OUTER_STRATA = Object.freeze([0, 1, 2, 9, 10, 11]);
function seasonForMonth(month) {
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

function publicSignature(model) {
  return createHash("sha256")
    .update(
      [
        model.githubLogin,
        model.milestone,
        model.levels.join(","),
        model.notches.join(","),
      ].join("|"),
    )
    .digest();
}

function selectGlintIndexes(model, signature) {
  const activeOuter = OUTER_STRATA.filter((index) => model.levels[index] > 0);
  const active = model.levels
    .map((level, index) => ({ level, index }))
    .filter(({ level }) => level > 0)
    .map(({ index }) => index);
  const candidates = activeOuter.length >= 2 ? activeOuter : active.length > 0 ? active : [...OUTER_STRATA];

  return Object.freeze(
    candidates
      .map((index) => ({
        index,
        rank: createHash("sha256")
          .update(signature)
          .update(String(index))
          .digest("hex"),
      }))
      .sort((left, right) => left.rank.localeCompare(right.rank))
      .slice(0, 3)
      .map(({ index }) => index),
  );
}

export function deriveSeasonalTheme(model) {
  const asOfDate = validateIsoDate(model.asOfDate);
  const month = Number(asOfDate.slice(5, 7));
  const day = Number(asOfDate.slice(8, 10));
  const season = seasonForMonth(month);
  const week = Math.min(4, Math.ceil(day / 7));
  const phaseIndex = week - 1;
  const palette = PALETTES[season];
  const signature = publicSignature(model);

  return Object.freeze({
    season,
    week,
    depth: palette.depth,
    main: palette.phases[phaseIndex],
    mist: palette.mist,
    glint: palette.glint,
    mistOpacity: MIST_OPACITIES[phaseIndex],
    glintOpacity: GLINT_OPACITIES[phaseIndex],
    gradient: GRADIENT_DIRECTIONS[signature[0] % GRADIENT_DIRECTIONS.length],
    emphasizedContour: signature[4] % 2 === 0 ? "upper" : "lower",
    glintIndexes: selectGlintIndexes(model, signature),
  });
}
