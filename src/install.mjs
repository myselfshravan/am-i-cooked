import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { claudeDir, homeDir } from "./store.mjs";

const pkg = fileURLToPath(new URL("..", import.meta.url));
const paths = (env) => ({ settings: join(claudeDir(env), "settings.json"), app: join(homeDir(env), "app"), previous: join(homeDir(env), "previous.json") });
const commandFor = (app) => `node "${join(app, "bin", "am-i-cooked.mjs").replaceAll("\\", "/")}" render`;
const read = (file) => {
  if (!existsSync(file)) return {};
  try {
    const v = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "") || "{}");
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {}
  throw new Error(`${file} is not valid JSON, so nothing was changed. Fix it and try again.`);
};
// Swap the finished file into place, so a crash can't leave half of someone's settings.
// Follows a symlink (dotfiles) and keeps the file's permissions.
const write = (file, v) => {
  mkdirSync(dirname(file), { recursive: true });
  const exists = existsSync(file), to = exists ? realpathSync(file) : file, tmp = `${to}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(v, null, 2) + "\n", { mode: 0o600 });
  if (exists) chmodSync(tmp, statSync(to).mode);
  renameSync(tmp, to);
};

/** Copy the app next to Claude Code's settings, so rendering never waits for npx. */
export function install(env = process.env) {
  const { settings, app, previous } = paths(env), current = read(settings), command = commandFor(app);
  mkdirSync(app, { recursive: true });
  const self = realpathSync(pkg) === realpathSync(app); // already running from the installed copy
  if (!self) for (const part of ["bin", "src", "package.json"]) cpSync(join(pkg, part), join(app, part), { recursive: true });
  const replaced = current.statusLine && current.statusLine.command !== command ? current.statusLine : null;
  if (current.statusLine?.command !== command) write(previous, { statusLine: current.statusLine ?? null });
  write(settings, { ...current, statusLine: { type: "command", command, refreshInterval: 10 } });
  return { settings, replaced };
}

/** Put back whatever status line was there before. */
export function uninstall(env = process.env) {
  const { settings, app, previous } = paths(env), current = read(settings);
  let result = "not-installed";
  if (current.statusLine?.command === commandFor(app)) {
    let old = null;
    try { old = JSON.parse(readFileSync(previous, "utf8")).statusLine; } catch {}
    const { statusLine, ...rest } = current;
    write(settings, old ? { ...rest, statusLine: old } : rest);
    result = old ? "restored" : "removed";
  }
  for (const p of [app, previous, join(homeDir(env), "cache")]) rmSync(p, { recursive: true, force: true });
  return { settings, result };
}
