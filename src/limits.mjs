import { num } from "./format.mjs";

export const WEEK = 7 * 86400, FIVE_HOURS = 5 * 3600;

/**
 * Will this limit last until it resets?
 * `runsOut` is the seconds until 100% at the average pace so far, or null if it will last.
 */
export function forecast(w, span, now) {
  const used = num(w?.used_percentage), reset = num(w?.resets_at);
  if (used == null) return null;
  const left = reset == null ? null : Math.max(0, reset - now), elapsed = left == null ? 0 : span - left;
  let runsOut = null;
  // Too early in a window, or barely used, and the pace means nothing yet.
  if (used < 100 && used >= 10 && elapsed > span * 0.1) {
    const out = ((100 - used) * elapsed) / used;
    if (out < left) runsOut = out;
  }
  const level = used >= 90 ? "act"
    : runsOut != null ? (used >= 75 || runsOut < left / 2 ? "act" : "warn")
    : used >= 75 ? "watch" : "ok";
  return { used, reset, runsOut, level };
}

/**
 * Limits are shared by every session, but each one only hears about them when Claude replies
 * there. So use the highest figure any session has seen for the same window. A session with no
 * limits yet borrows the saved ones; once it has some, a missing window means the plan has none.
 * Once the saved week has ended, show the new one as empty with its expected reset.
 */
export function mergeLimits(own, now, cache) {
  const saved = cache.load("limits") ?? {}, r = {};
  const reported = Object.values(own ?? {}).some((w) => num(w?.used_percentage) != null);
  let changed = false;
  for (const k of ["five_hour", "seven_day"]) {
    const o = own?.[k], s = saved[k];
    if (num(o?.used_percentage) != null && (num(o.resets_at) == null || o.resets_at > now)) {
      const same = s && num(o.resets_at) != null && Math.abs(o.resets_at - s.resets_at) <= 120;
      r[k] = same && s.used_percentage > o.used_percentage ? { ...o, used_percentage: s.used_percentage } : o;
      const newer = num(o.resets_at) && (!s || o.resets_at > s.resets_at + 120
        || (same && o.used_percentage > s.used_percentage));
      if (newer) { saved[k] = { used_percentage: o.used_percentage, resets_at: o.resets_at }; changed = true; }
    } else if (s?.resets_at > now) { if (!reported) r[k] = s; }
    else if (k === "seven_day" && s && now - s.resets_at < WEEK) r[k] = { used_percentage: 0, resets_at: s.resets_at + WEEK };
  }
  if (changed) cache.save("limits", null, saved);
  return r;
}
