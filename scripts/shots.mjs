// Draws README images from real output, so they can never drift from the code.
import { writeFileSync } from "node:fs";
import { width } from "../src/ansi.mjs";
import { defaults } from "../src/config.mjs";
import { render } from "../src/render.mjs";
import { samples } from "../src/sample.mjs";
import { themes } from "../src/themes.mjs";

const CW = 9.05, LH = 24, PAD = 28, COLS = 112;
const now = new Date(2026, 11, 23, 15, 8).getTime() / 1000;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function drawLine(ansi, y) {
  let out = "", x = 0, color = "#ccc", bold = false;
  for (const t of ansi.split(/(\x1b\[[0-9;]*m)/)) {
    const code = /^\x1b\[([0-9;]*)m$/.exec(t)?.[1];
    if (code === "0") { color = "#ccc"; bold = false; } else if (code === "1") bold = true;
    else if (code) color = `rgb(${code.split(";").slice(2)})`;
    else if (t) {
      const w = width(t) * CW, x0 = PAD + x;
      if (/^━+$/.test(t)) out += `<rect x="${x0.toFixed(1)}" y="${y - 6.5}" width="${w.toFixed(1)}" height="3" fill="${color}"/>`;
      else if (t.trim()) out += `<text x="${x0.toFixed(1)}" y="${y}" fill="${color}"${bold ? ' font-weight="700"' : ""} textLength="${w.toFixed(1)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${esc(t)}</text>`;
      x += w;
    }
  }
  return out;
}

function svg(file, label, blocks) {
  let y = PAD + 14, body = "";
  for (const b of blocks) {
    if (b.bg) body += `<rect x="12" y="${y - 22}" width="${COLS * CW + 2 * PAD - 24}" height="${LH * (b.text.split("\n").length + 1) + 14}" rx="8" fill="${b.bg}"/>`;
    body += `<text x="${PAD}" y="${y}" fill="${b.bg ? "#6b7088" : "#7f849c"}" font-size="13">${esc(b.title)}</text>`;
    for (const l of b.text.split("\n")) body += drawLine(l, (y += LH));
    y += LH * 1.9;
  }
  const w = Math.round(COLS * CW + 2 * PAD), h = Math.round(y - LH * 0.9);
  writeFileSync(new URL(`../assets/${file}`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="15"><rect width="100%" height="100%" rx="12" fill="#181825"/>${body}</svg>\n`);
}

const draw = (s, theme) => render(s.d, { now, facts: s.facts, config: { ...defaults, theme }, env: { COLUMNS: COLS + 4, COLORTERM: "truecolor" } });
const all = samples(now);
svg("demo.svg", "am-i-cooked in three sessions: not cooked, getting cooked, and cooked", Object.values(all).map((s) => ({ title: s.title, text: draw(s, "neon") })));
svg("themes.svg", "The five am-i-cooked themes", Object.keys(themes).map((t) => ({ title: t, text: draw(all.busy, t), bg: t === "light" ? "#f6f7fb" : "" })));
