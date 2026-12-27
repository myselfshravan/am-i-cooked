import { width } from "./ansi.mjs";

// A row is a list of parts: { p: priority, t: text, j: joined }.
// A joined part belongs to the group before it; any other part starts a new group.
const GROUP = "    ", JOIN = "  ";
export const line = (parts) => parts.map((x, i) => (i ? (x.j ? JOIN : GROUP) : "") + x.t).join("");

function dropToFit(parts, max) {
  parts = [...parts];
  while (parts.length > 1 && width(line(parts)) > max) {
    const low = Math.min(...parts.map((x) => x.p));
    parts.splice(parts.findLastIndex((x) => x.p === low), 1);
  }
  return parts;
}

/**
 * `build(cells)` returns the rows drawn with bars that wide. Use the widest bars that fit:
 * first with everything shown, then without minor parts (p < 4), then drop parts one by one.
 */
export function layout(build, max) {
  const rowsAt = (cells, min) => build(cells).map((r) => r.filter((x) => x.t && x.p >= min)).filter((r) => r.length);
  for (const [min, least] of [[0, 10], [4, 8]])
    for (let cells = 20; cells >= least; cells--) {
      const rows = rowsAt(cells, min).map(line);
      if (rows.every((r) => width(r) <= max)) return rows.join("\n");
    }
  return rowsAt(8, 0).map((r) => line(dropToFit(r, max))).join("\n");
}
