export const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Drop control and text-direction characters, so a branch or folder name can't inject terminal codes. */
export const clean = (s) => String(s ?? "").replace(/[\x00-\x1f\x7f-\x9f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, "");

export const clip = (s, n) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s);

/** Never rounds up to 100%, because that means the limit is hit. */
export const percent = (p) => `${p < 100 ? Math.min(99, Math.max(0, Math.round(p))) : Math.round(p)}%`;

/** 950, 44k, 4.3M, 1.2B */
export const tokens = (n) => {
  const short = (v, unit) => v.toFixed(1).replace(/\.0$/, "") + unit;
  return n >= 999.95e6 ? short(n / 1e9, "B") : n >= 999500 ? short(n / 1e6, "M") : n >= 1000 ? Math.round(n / 1000) + "k" : String(n);
};

export const bytes = (n) =>
  n >= 1e9 ? (n / 1e9).toFixed(1) + "GB" : n >= 1e6 ? (n / 1e6).toFixed(n < 9.95e6 ? 1 : 0) + "MB" : Math.ceil(n / 1e3) + "KB";

/**
 * How many tokens "100% context" means. Claude Code measures the percentage against the
 * auto-compact window, which it does not report, so work it out: the percentage is rounded,
 * so take the roundest number that would produce it. Null when there is too little to go on.
 */
export function contextLimit(used, pct, size) {
  if (!used || pct == null) return null;
  if (size && Math.abs((used * 100) / size - pct) <= 1) return size;
  if (pct < 10 || pct >= 100) return null;
  const low = (used * 100) / (pct + 0.5), high = (used * 100) / (pct - 0.5);
  for (const step of [1e5, 5e4, 25e3, 1e4, 5e3, 1e3]) {
    const n = Math.ceil(low / step) * step;
    if (n <= high) return n;
  }
  return null;
}

/** 45s, 22m, 4h22m, 21h, 3d4h */
export const duration = (s) => {
  s = Math.max(0, Math.floor(s));
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  if (d) return `${d}d${h ? h + "h" : ""}`;
  if (h) return `${h}h${m && h < 10 ? String(m).padStart(2, "0") + "m" : ""}`;
  return m ? `${m}m` : `${s}s`;
};

/** "resets Sun 7:30pm" when far off, "resets 7:30pm (4h22m)" within a day, "resets in 22m" in the last hour. */
export function resetText(at, now, clock = "12h") {
  const left = at - now;
  if (left < 3600) return `resets in ${duration(Math.max(60, left))}`;
  const t = new Date(Math.round(at / 60) * 60000), h = t.getHours(), mm = String(t.getMinutes()).padStart(2, "0");
  const time = clock === "24h"
    ? `${String(h).padStart(2, "0")}:${mm}`
    : `${h % 12 || 12}${mm === "00" ? "" : ":" + mm}${h < 12 ? "am" : "pm"}`;
  if (left < 86400) return `resets ${time} (${duration(left)})`;
  const next = left > 6 * 86400 && t.getDay() === new Date(now * 1000).getDay() ? "next " : "";
  return `resets ${next}${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][t.getDay()]} ${time}`;
}
