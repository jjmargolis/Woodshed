// What the time ruler shows at a given zoom. Pure; unit-tested.
//
// The ruler is a tape of cells. A cell is one second whenever a second is at least
// `minCellPx` wide; zoomed further out, cells grow to the next size that is. Zoomed far
// in, each one-second cell gains tick marks at half or tenth seconds. Labels sit on cell
// boundaries, far enough apart not to collide.
const CELL_SEC = [1, 5, 10, 30, 60, 300];
const LABEL_SEC = [1, 2, 5, 10, 30, 60, 120, 300, 600];

export function rulerScale(pxPerSec, { minCellPx = 8, minLabelPx = 64 } = {}) {
  const cell = CELL_SEC.find((c) => c * pxPerSec >= minCellPx) ?? CELL_SEC.at(-1);
  const tick = cell > 1 ? null : pxPerSec >= 160 ? 0.1 : pxPerSec >= 48 ? 0.5 : null;
  const label = LABEL_SEC.find((l) => l % cell === 0 && l * pxPerSec >= minLabelPx) ?? LABEL_SEC.at(-1);
  return { cell, tick, label };
}
