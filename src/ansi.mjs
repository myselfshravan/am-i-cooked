const RESET = "\x1b[0m", BOLD = "\x1b[1m";
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** Which colour codes the terminal takes: "truecolor", "256" or "none". */
export function colorDepth(setting, env) {
  if (setting && setting !== "auto") return setting;
  if (env.NO_COLOR) return "none";
  return /truecolor|24bit/i.test(env.COLORTERM ?? "") ? "truecolor" : "256";
}

export function painter(theme, depth) {
  const code = ([r, g, b]) => {
    if (depth === "truecolor") return `\x1b[38;2;${r};${g};${b}m`;
    const step = (v) => Math.round((v / 255) * 5);
    return `\x1b[38;5;${16 + 36 * step(r) + 6 * step(g) + step(b)}m`;
  };
  const off = depth === "none";
  const paint = (role, s) => (off ? s : code(theme[role]) + s + RESET);
  return {
    paint,
    dim: (s) => paint("dim", s),
    strong: (role, s) => (off ? s : BOLD + paint(role, s)),
    gradient(s) {
      if (off) return s;
      const chars = [...s], stops = theme.gradient;
      return BOLD + chars.map((ch, i) => {
        const x = (chars.length > 1 ? i / (chars.length - 1) : 0) * (stops.length - 1);
        const at = Math.min(stops.length - 2, Math.floor(x));
        return code(mix(stops[at], stops[at + 1], x - at)) + ch;
      }).join("") + RESET;
    },
  };
}

const ANSI = /\x1b\[[0-9;]*m/g;
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Emoji_Presentation}\uff01-\uff60]/u;
const ZERO = /[\p{Mark}\u200b-\u200d\ufe0e\ufe0f]/u;
export const strip = (s) => s.replace(ANSI, "");
/** Terminal columns a string takes up. */
export const width = (s) => [...strip(s)].reduce((n, ch) => n + (ZERO.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1), 0);

/** Cut a coloured string to `max` columns, keeping its colour codes intact. */
export function truncate(s, max) {
  if (width(s) <= max) return s;
  let out = "", used = 0;
  for (const piece of s.split(/(\x1b\[[0-9;]*m)/)) {
    if (piece.startsWith("\x1b")) { out += piece; continue; }
    for (const ch of piece) {
      if (used + width(ch) > max - 1) return out + "…" + (s.includes("\x1b") ? RESET : "");
      out += ch;
      used += width(ch);
    }
  }
  return out;
}
