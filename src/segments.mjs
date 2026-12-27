import { basename } from "node:path";
import { homedir } from "node:os";
import { bytes, clean, clip, contextLimit, duration, num, resetText, tokens } from "./format.mjs";
import { FIVE_HOURS, WEEK, forecast } from "./limits.mjs";

// Each segment takes the context and returns parts: { p: priority, t: text, j: joined }.
// Lower priorities disappear first in a narrow window. Return [] to show nothing.
//
// ctx: d (Claude Code's JSON), now, cells (bar width), first (nothing before it in the row),
//      paint/dim/strong/gradient, bar, git, session, limits, config

const label = (s) => s.padEnd(7); // so bars in different rows line up
const percent = (p) => `${Math.round(p)}%`;

function limitParts(ctx, name, window, span, [base, hint, reset], big) {
  const f = forecast(window, span, ctx.now);
  if (!f) return [];
  const meter = big ? `${ctx.dim(label(name))} ${ctx.bar(f.used, f.level)} ` : `${ctx.dim(name)} `;
  return [
    { p: base, t: meter + ctx.strong(f.level, percent(f.used).padStart(big ? 3 : 0)) },
    { p: hint, j: 1, t: f.used >= 100 ? ctx.strong("act", "limit hit") : f.runsOut != null ? ctx.paint(f.level, `runs out in ~${duration(f.runsOut)}`) : "" },
    { p: reset, j: 1, t: f.reset == null ? "" : ctx.dim(resetText(f.reset, ctx.now, ctx.config.clock)) },
  ];
}

export const segments = {
  model: ({ d, gradient, dim, paint }) => [{
    p: 9,
    t: gradient(clean(d.model?.display_name || "Claude"))
      + (d.effort?.level ? dim(" " + clean(d.effort.level)) : "")
      + (d.fast_mode ? paint("watch", " fast") : ""),
  }],

  folder: ({ cwd, strong }) => [{ p: 8, t: strong("accent", cwd === homedir() ? "~" : clip(clean(basename(cwd) || "/"), 24)) }],

  git: ({ git, paint }) => {
    if (!git) return [];
    const counts = [[git.conflicts, "!", "act"], [git.staged, "+", "ok"], [git.changed, "~", "watch"],
      [git.untracked, "?", "dim"], [git.ahead, "↑", "accent"], [git.behind, "↓", "warn"]];
    return [{ p: 7, j: 1, t: [paint("text", clip(clean(git.branch), 26)), ...counts.filter((c) => c[0]).map(([n, s, role]) => paint(role, s + n))].join(" ") }];
  },

  pr: ({ d, paint }) => {
    if (!num(d.pr?.number)) return [];
    const role = { approved: "ok", changes_requested: "act", pending: "watch" }[d.pr.review_state] ?? "dim";
    return [{ p: 5, j: 1, t: paint(role, `PR #${d.pr.number}`) }];
  },

  agent: ({ d, paint }) => (d.agent?.name ? [{ p: 4, t: paint("accent", "@" + clip(clean(d.agent.name), 20)) }] : []),

  // An API-price estimate: only meaningful when there is no plan limit to show.
  cost: ({ d, limits, dim }) => (!limits.seven_day && !limits.five_hour && num(d.cost?.total_cost_usd)
    ? [{ p: 4, t: dim(`$${d.cost.total_cost_usd.toFixed(2)}`) }] : []),

  vim: ({ d, dim }) => (d.vim?.mode ? [{ p: 4, t: dim(clean(d.vim.mode)) }] : []),

  week: (ctx) => limitParts(ctx, "week", ctx.limits.seven_day, WEEK, [8, 5, 4], ctx.first),
  fiveHour: (ctx) => limitParts(ctx, "5h", ctx.limits.five_hour, FIVE_HOURS, [7, 6, 3], ctx.first),

  context: (ctx) => {
    const p = num(ctx.d.context_window?.used_percentage), used = num(ctx.d.context_window?.total_input_tokens);
    if (p == null) return [];
    const limit = contextLimit(used, p, num(ctx.d.context_window.context_window_size));
    const size = used ? ctx.dim(`  ${tokens(used)} ${limit ? `of ${limit.exact ? "" : "~"}${tokens(limit.tokens)}` : "used"}`) : "";
    const role = p >= 85 ? "act" : p >= 70 ? "warn" : p >= 50 ? "watch" : "ok";
    return [
      { p: 8, t: `${ctx.dim(label("context"))} ${ctx.bar(p, role)} ${ctx.strong(role, percent(p).padStart(3))}${size}` },
      { p: 7, j: 1, t: p >= 85 ? ctx.strong("act", "/compact now") : p >= 70 ? ctx.paint("warn", "/compact soon") : "" },
    ];
  },

  // Time left before the prompt cache goes cold, then what the next message will cost.
  cache: ({ d, now, paint, dim }) => {
    const c = d.prompt_cache, left = (num(c?.expires_at) ?? 0) - now;
    if (!c) return [];
    if (c.warm && left > 0) {
      const soon = left < (c.ttl === "5m" ? 60 : 600);
      return [{ p: soon ? 6 : 4, j: 1, t: soon ? paint("watch", `cache expires in ${duration(left)}`) : dim(`cache ${duration(left)} left`) }];
    }
    const size = num(c.recache_tokens_if_cold) ?? num(d.context_window?.total_input_tokens) ?? 0;
    return [size < 30000 ? { p: 4, j: 1, t: dim("cache expired") }
      : { p: 6, j: 1, t: paint("accent", `cache expired, next msg reloads ${tokens(size)}`) }];
  },

  tokens: ({ session: s, paint, dim }) => {
    if (!s) return [];
    const counting = s.bytes - s.read > 1e6;
    return [
      { p: 9, t: `${dim(label("tokens"))} ${paint("text", tokens(s.all))}${dim(" total")}` },
      { p: 8, j: 1, t: counting ? paint("watch", `counting ${Math.floor((s.read / s.bytes) * 100)}%`) : "" },
      { p: 7, j: 1, t: `${paint("text", tokens(s.out))}${dim(" written")}` },
      { p: 6, j: 1, t: s.hit ? `${paint("text", tokens(s.hit))}${dim(" cached")}` : "" },
    ];
  },

  agents: ({ session: s, paint }) => (s?.working ? [{ p: 8, t: paint("accent", `${s.working} agent${s.working === 1 ? "" : "s"} working`) }] : []),

  log: ({ session: s, paint }) => (s?.bytes >= 200e6 ? [{ p: 5, t: paint("watch", `log is ${bytes(s.bytes)}`) }] : []),
};
