import { readFileSync } from "node:fs";
import { join } from "node:path";
import { claudeDir } from "./store.mjs";
import { segments } from "./segments.mjs";
import { themes } from "./themes.mjs";

export const defaults = {
  theme: "neon",
  bar: "line",
  clock: "12h",
  color: "auto",
  rows: [
    ["model", "folder", "git", "pr", "agent", "cost", "vim"],
    ["week", "fiveHour"],
    ["context", "cache"],
    ["tokens", "log", "agents"],
  ],
};
const choices = { bar: ["line", "block", "dots", "ascii"], clock: ["12h", "24h"], color: ["auto", "truecolor", "256", "none"], theme: Object.keys(themes) };

export const configPath = (env = process.env) => env.COOKED_CONFIG || join(claudeDir(env), "am-i-cooked.json");

/** Check a config. Bad values fall back to the default and are named in `problems`. */
export function resolve(raw) {
  const config = { ...defaults }, problems = [];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { config, problems: ["config must be a JSON object"] };
  for (const [k, v] of Object.entries(raw)) {
    if (k === "$schema") continue;
    if (k === "rows") {
      if (!Array.isArray(v) || !v.every(Array.isArray)) { problems.push("rows must be a list of lists"); continue; }
      const bad = v.flat().filter((n) => !Object.hasOwn(segments, n));
      if (bad.length) problems.push(`unknown segment "${bad[0]}"`);
      if (!v.flat().length) { problems.push("rows is empty"); continue; }
      config.rows = v.map((r) => r.filter((n) => Object.hasOwn(segments, n)));
    } else if (Object.hasOwn(choices, k)) {
      if (choices[k].includes(v)) config[k] = v;
      else problems.push(`${k} must be one of ${choices[k].join(", ")}`);
    } else problems.push(`unknown setting "${k}"`);
  }
  return { config, problems };
}

export function loadConfig(env = process.env) {
  let text;
  try { text = readFileSync(configPath(env), "utf8"); } catch { return { config: defaults, problems: [] }; }
  try { return resolve(JSON.parse(text.replace(/^\uFEFF/, ""))); } catch { return { config: defaults, problems: ["am-i-cooked.json is not valid JSON"] }; }
}
