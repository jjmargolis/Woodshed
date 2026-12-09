// Row for each loop so that loops overlapping in time never share one: sorted by start,
// each takes the first row whose last loop has ended. Overlaps deeper than maxRows share the
// last row. Returns { row: Map(id -> n), rows }. Pure; unit-tested.
export function packLoops(loops, maxRows = 4) {
  const ends = [];
  const row = new Map();
  for (const l of [...loops].sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec)) {
    let r = ends.findIndex((end) => end <= l.startSec);
    if (r < 0) r = Math.min(ends.length, maxRows - 1);
    ends[r] = Math.max(ends[r] || 0, l.endSec);
    row.set(l.id, r);
  }
  return { row, rows: ends.length };
}
