// What the time ruler shows at a given zoom. Pure; unit-tested.
//
// The ruler is a tape of cells. Cell sizes come from a ladder in which every size divides
// the next (1, 5, 15, 30, 60 s, then 5 min), so a coarser cell always starts and ends on
// finer cell boundaries and the levels nest.
//
// Two neighbouring levels are reported at once: `fine` is the smallest size whose cells are
// at least FADE_FROM px wide, with weight `mix` that reaches 1 when they are FULL_AT px
// wide; `coarse` is the next size up. The lane draws whichever weighs more as boxes and the
// other as fading ticks, so zooming never swaps one tape for another.
//
// Zoomed far in, each one-second cell gains tick marks at half or tenth seconds. `label` is
// the spacing of milestones (bold lines with the time against them): on cell boundaries, far
// enough apart that their times do not collide.
export const CELL_SEC = [1, 5, 15, 30, 60, 300];
const LABEL_SEC = [1, 2, 5, 15, 30, 60, 120, 300, 600];
const FADE_FROM = 6;
const FULL_AT = 12;

export function rulerScale(pxPerSec, { minLabelPx = 64 } = {}) {
  let i = CELL_SEC.findIndex((c) => c * pxPerSec >= FADE_FROM);
  if (i < 0) i = CELL_SEC.length - 1;
  const fine = CELL_SEC[i];
  const mix = Math.min(1, Math.max(0, (fine * pxPerSec - FADE_FROM) / (FULL_AT - FADE_FROM)));
  const coarse = mix < 1 && i + 1 < CELL_SEC.length ? CELL_SEC[i + 1] : null;
  const tick = fine > 1 ? null : pxPerSec >= 160 ? 0.1 : pxPerSec >= 48 ? 0.5 : null;
  const unit = coarse ?? fine;
  const label = LABEL_SEC.find((l) => l % unit === 0 && l * pxPerSec >= minLabelPx) ?? LABEL_SEC.at(-1);
  return { fine, coarse, mix: coarse ? mix : 1, tick, label };
}
