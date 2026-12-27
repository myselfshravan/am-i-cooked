import { execFileSync } from "node:child_process";

export function parseStatus(out) {
  const g = { branch: "", ahead: 0, behind: 0, staged: 0, changed: 0, untracked: 0, conflicts: 0 };
  let oid = "";
  for (const l of out.split("\n")) {
    if (l.startsWith("# branch.oid ")) oid = l.slice(13, 20);
    else if (l.startsWith("# branch.head ")) g.branch = l.slice(14);
    else if (l.startsWith("# branch.ab ")) [g.ahead, g.behind] = l.slice(12).split(" ").map((n) => Math.abs(+n));
    else if (l[0] === "1" || l[0] === "2") { if (l[2] !== ".") g.staged++; if (l[3] !== ".") g.changed++; }
    else if (l[0] === "u") g.conflicts++;
    else if (l[0] === "?") g.untracked++;
  }
  if (g.branch === "(detached)") g.branch = "@" + oid;
  return g;
}

/** Branch and change counts for a folder, or null outside a repo. Cached for 5 seconds. */
export function gitStatus(cwd, now, cache) {
  const c = cache.load("git", cwd);
  if (c && now - c.t < (c.ttl ?? 5) && now >= c.t) return c.g;
  let g = null, ttl = 5;
  try {
    g = parseStatus(execFileSync("git", ["--no-optional-locks", "-C", cwd, "status", "--porcelain=v2", "--branch"],
      { encoding: "utf8", timeout: 800, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64e6, windowsHide: true }));
  } catch (e) {
    // Too big to check quickly: keep the last answer and ask less often.
    if (e?.code === "ETIMEDOUT") { g = c?.g ?? null; ttl = 60; }
  }
  cache.save("git", cwd, { t: now, g, ttl });
  return g;
}
