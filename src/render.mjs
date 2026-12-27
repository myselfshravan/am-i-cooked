import { colorDepth, painter } from "./ansi.mjs";
import { defaults } from "./config.mjs";
import { gitStatus } from "./git.mjs";
import { layout } from "./layout.mjs";
import { mergeLimits } from "./limits.mjs";
import { segments } from "./segments.mjs";
import { sessionStats } from "./session.mjs";
import { store } from "./store.mjs";
import { themes } from "./themes.mjs";

const BARS = { line: ["━", "━"], block: ["█", "░"], dots: ["●", "○"], ascii: ["=", "-"] };

/**
 * Turn Claude Code's status line JSON into text.
 * `facts` can supply git, session and limits directly, which skips reading them from disk.
 */
export function render(d, { config = defaults, env = process.env, now = Date.now() / 1000, facts, problems = [] } = {}) {
  d = d && typeof d === "object" ? d : {};
  const max = Math.max(20, (Number(env.COLUMNS) || 80) - 4); // Claude Code clips the last few columns
  const cwd = String(d.workspace?.current_dir || d.cwd || process.cwd());
  const ink = painter(themes[config.theme], colorDepth(config.color, env));
  const cache = store(env), wants = new Set(config.rows.flat());
  const attempt = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
  const { git, session, limits } = facts ?? {
    git: wants.has("git") ? gitStatus(cwd, now, cache) : null,
    session: ["tokens", "agents", "log"].some((n) => wants.has(n)) ? attempt(() => sessionStats(d.transcript_path, now, cache), null) : null,
    limits: attempt(() => mergeLimits(d.rate_limits, now, cache), d.rate_limits ?? {}),
  };

  // Without colour, both halves of a bar would look the same, so use different characters.
  const [on, off] = config.bar === "line" && colorDepth(config.color, env) === "none" ? BARS.ascii : BARS[config.bar];
  const build = (cells) => {
    const bar = (pct, role) => {
      const p = Math.min(100, Math.max(0, pct)), full = p > 0 ? Math.max(1, Math.round((p / 100) * cells)) : 0;
      return ink.paint(role, on.repeat(full)) + ink.paint("track", off.repeat(cells - full));
    };
    const rows = config.rows.map((names) => names.reduce((parts, name) => {
      const ctx = { ...ink, d, now, cwd, cells, bar, git, session, limits, config, first: !parts.length };
      // One broken segment must not take the others down.
      return parts.concat(attempt(() => segments[name](ctx), []).filter((x) => x.t));
    }, []));
    if (problems.length) rows.push([{ p: 9, t: ink.paint("warn", `am-i-cooked: ${problems[0]}`) }]);
    return rows;
  };
  return layout(build, max);
}
