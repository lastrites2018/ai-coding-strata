const CARD_WIDTH = 800;
const CARD_HEIGHT = 400;
const FIELD_LEFT = 28;
const FIELD_RIGHT = 772;
const FIELD_BASELINE = 338;
const BUCKET_WIDTH = (FIELD_RIGHT - FIELD_LEFT) / 12;

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function number(value) {
  return Number(value.toFixed(2));
}

function buildSlab(level, notch, index) {
  const x0 = FIELD_LEFT + index * BUCKET_WIDTH;
  const x1 = x0 + BUCKET_WIDTH;
  const rise = level === 0 ? 34 : 48 + level * 36;
  const top = FIELD_BASELINE - rise;
  const notchOffset = (notch - 1) * 12;
  const p1x = x0 + BUCKET_WIDTH * 0.28;
  const p2x = x0 + BUCKET_WIDTH * 0.62;
  const p3x = x0 + BUCKET_WIDTH * 0.82;
  const opacity = number(0.18 + level * 0.115);

  return {
    path: [
      `M ${number(x0)} ${FIELD_BASELINE}`,
      `L ${number(x0)} ${number(top + 22)}`,
      `L ${number(p1x)} ${number(top + notchOffset)}`,
      `L ${number(p2x)} ${number(top + 19 - notchOffset)}`,
      `L ${number(p3x)} ${number(top + 7)}`,
      `L ${number(x1)} ${number(top + 28)}`,
      `L ${number(x1)} ${FIELD_BASELINE}`,
      "Z",
    ].join(" "),
    opacity,
    crest: [number(x0 + BUCKET_WIDTH * 0.5), number(top + 10)],
  };
}

function buildContour(crests, offset) {
  return crests
    .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x} ${number(y + offset)}`)
    .join(" ");
}

export function renderCard(model) {
  const githubLogin = escapeXml(model.githubLogin);
  const milestone = escapeXml(model.milestone);
  const periodLabel = escapeXml(
    model.periodEnd === null
      ? "ROLLING 12M"
      : `ROLLING 12M · UPDATED ${model.periodEnd.replace("-", ".")}`,
  );
  const slabs = model.levels.map((level, index) => buildSlab(level, model.notches[index], index));
  const slabMarkup = slabs
    .map(
      ({ path, opacity }) =>
        `    <path d="${path}" fill="#3a9bff" fill-opacity="${opacity}" stroke="#0b0e14" stroke-width="4"/>`,
    )
    .join("\n");
  const crests = slabs.map(({ crest }) => crest);
  const upperContour = buildContour(crests, 26);
  const lowerContour = buildContour(crests, 56);
  const title = escapeXml(`${model.githubLogin} AI practice strata, ${model.milestone} tokens`);
  const description = escapeXml(
    `Twelve coarse activity bands form a changing signature. ${model.activeBuckets} bands contain activity.${model.periodEnd === null ? "" : ` Updated ${model.periodEnd}.`}`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" role="img" aria-labelledby="card-title card-desc">
  <title id="card-title">${title}</title>
  <desc id="card-desc">${description}</desc>
  <rect x="1" y="1" width="798" height="398" rx="28" fill="#090b10" stroke="#242a35" stroke-width="2"/>
  <text x="28" y="38" fill="#8992a3" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="500" letter-spacing="2.2">STRATA SIGNATURE</text>
  <text x="772" y="38" fill="#8992a3" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="500" letter-spacing="1.6" text-anchor="end">${periodLabel}</text>
  <g aria-hidden="true">
${slabMarkup}
    <path d="${upperContour}" fill="none" stroke="#b9dcff" stroke-opacity="0.42" stroke-width="1"/>
    <path d="${lowerContour}" fill="none" stroke="#b9dcff" stroke-opacity="0.24" stroke-width="1"/>
    <line x1="28" y1="338" x2="772" y2="338" stroke="#b9dcff" stroke-opacity="0.2" stroke-width="1"/>
  </g>
  <g aria-hidden="true">
    <line x1="156" y1="203" x2="260" y2="203" stroke="#e9f3ff" stroke-opacity="0.48"/>
    <line x1="540" y1="203" x2="644" y2="203" stroke="#e9f3ff" stroke-opacity="0.48"/>
    <rect x="252" y="143" width="296" height="120" fill="#0d1119" fill-opacity="0.9" stroke="#e9f3ff" stroke-opacity="0.12"/>
  </g>
  <text x="400" y="232" fill="#f5f9ff" font-family="Inter, ui-sans-serif, system-ui, sans-serif" font-size="92" font-weight="500" letter-spacing="-7" text-anchor="middle">${milestone}</text>
  <text x="400" y="252" fill="#8992a3" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="10" font-weight="500" letter-spacing="2.4" text-anchor="middle">TOKENS</text>
  <text x="28" y="376" fill="#8992a3" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="500" letter-spacing="2.2">@${githubLogin}</text>
  <text x="772" y="376" fill="#8992a3" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12" font-weight="500" letter-spacing="2.2" text-anchor="end">${model.activeBuckets}/12 ACTIVE STRATA</text>
</svg>
`;
}
