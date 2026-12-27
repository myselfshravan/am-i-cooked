import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
export const homeDir = (env = process.env) => env.COOKED_HOME || join(claudeDir(env), "am-i-cooked");

/** Small JSON cache. Every failure is silent: a cache must never break the status line. */
export function store(env = process.env) {
  const dir = join(homeDir(env), "cache");
  const file = (kind, key) => join(dir, key ? `${kind}-${createHash("sha1").update(key).digest("hex").slice(0, 16)}.json` : `${kind}.json`);
  return {
    load(kind, key) { try { return JSON.parse(readFileSync(file(kind, key), "utf8")); } catch { return null; } },
    save(kind, key, value) {
      try {
        const to = file(kind, key), tmp = `${to}.${process.pid}.tmp`;
        if (!existsSync(to)) { mkdirSync(dir, { recursive: true, mode: 0o700 }); prune(dir); }
        writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
        renameSync(tmp, to);
      } catch {}
    },
  };
}

// Forget sessions and folders not seen for a month.
function prune(dir) {
  for (const name of readdirSync(dir)) {
    if (!/^(git|session)-[0-9a-f]{16}\.json/.test(name)) continue;
    try { if (Date.now() - statSync(join(dir, name)).mtimeMs > 30 * 864e5) unlinkSync(join(dir, name)); } catch {}
  }
}
