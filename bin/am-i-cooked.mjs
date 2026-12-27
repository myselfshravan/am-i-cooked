#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { configPath, defaults, loadConfig } from "../src/config.mjs";
import { install, uninstall } from "../src/install.mjs";
import { render } from "../src/render.mjs";
import { samples } from "../src/sample.mjs";
import { segments } from "../src/segments.mjs";
import { themes } from "../src/themes.mjs";

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };
const env = { ...process.env, COLUMNS: process.env.COLUMNS || String(process.stdout.columns || 100) };
const command = args.find((a) => !a.startsWith("-")) ?? (args.includes("--version") || args.includes("-v") ? "version" : process.stdin.isTTY || args.length ? "help" : "render");

const show = (config) => {
  for (const s of Object.values(samples())) console.log(`\n\x1b[2m${s.title}\x1b[0m\n${render(s.d, { config, env, facts: s.facts })}`);
};

const commands = {
  render() {
    // Claude Code blanks the line on a non-zero exit, so always print something and exit 0.
    try {
      const d = JSON.parse(readFileSync(0, "utf8"));
      const { config, problems } = loadConfig(process.env);
      console.log(render(d, { config, problems }));
    } catch (e) { console.log(`am-i-cooked: ${String(e?.message).replace(/[\x00-\x1f\x7f-\x9f]/g, " ").slice(0, 120)}`); }
  },
  init() {
    const { settings, replaced } = install();
    show(loadConfig().config);
    console.log(`\nInstalled in ${settings}. Claude Code picks it up within a few seconds.`);
    if (replaced) console.log("Your previous status line is saved. `npx github:myselfshravan/am-i-cooked uninstall` brings it back.");
    console.log(`To customise it, create ${configPath()} (see \`npx github:myselfshravan/am-i-cooked config\`).`);
  },
  uninstall() {
    const { result } = uninstall();
    console.log({ restored: "Removed. Your previous status line is back.", removed: "Removed.", "not-installed": "am-i-cooked was not your current status line, so settings.json was left alone." }[result]);
  },
  demo() {
    const theme = flag("theme"), { config } = loadConfig();
    if (theme && !Object.hasOwn(themes, theme)) throw new Error(`No theme called "${theme}". Try: ${Object.keys(themes).join(", ")}`);
    show({ ...config, theme: theme ?? config.theme });
  },
  themes() {
    const { d, facts } = samples().busy;
    for (const theme of Object.keys(themes)) console.log(`\n${theme}\n${render(d, { config: { ...defaults, theme }, env, facts })}`);
  },
  config() {
    console.log(JSON.stringify(defaults, null, 2));
    console.log(`\nSave any of these settings in ${configPath()}\nSegments: ${Object.keys(segments).join(", ")}\nThemes:   ${Object.keys(themes).join(", ")}`);
  },
  version() { console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version); },
  help() {
    console.log(`am-i-cooked: a Claude Code status line that tells you whether you'll run out

  npx github:myselfshravan/am-i-cooked init         install it (keeps a copy of your current status line)
  npx github:myselfshravan/am-i-cooked uninstall    remove it and bring the old one back
  npx github:myselfshravan/am-i-cooked demo         preview it  [--theme ${Object.keys(themes).join("|")}]
  npx github:myselfshravan/am-i-cooked themes       see every theme
  npx github:myselfshravan/am-i-cooked config       print the settings you can change`);
  },
};

try {
  if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command "${command}". Try: npx github:myselfshravan/am-i-cooked help`);
  commands[command]();
} catch (e) { console.error(e.message); process.exitCode = 1; }
