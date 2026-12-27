import { truncate, width } from "./ansi.mjs";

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
 * first with everything shown, then with minor parts (p < 4) dropped from the rows that are
 * too long, then dropping more from those rows. One long row never costs another its details.
 */
export function layout(build, max) {
  const rowsAt = (cells) => build(cells).map((r) => r.filter((x) => x.t)).filter((r) => r.length);
  const fits = (r) => width(line(r)) <= max;
  const major = (r) => (fits(r) ? r : r.filter((x) => x.p >= 4));
  for (const [trim, least] of [[(r) => r, 10], [major, 8]])
    for (let cells = 20; cells >= least; cells--) {
      const rows = rowsAt(cells).map(trim).filter((r) => r.length);
      if (rows.every(fits)) return rows.map(line).join("\n");
    }
  return rowsAt(8).map((r) => truncate(line(dropToFit(r, max)), max)).join("\n");
}
