import { closeSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const logsIn = (dir) => {
  try { return readdirSync(dir, { recursive: true }).filter((n) => n.endsWith(".jsonl")).map((n) => join(dir, n)); } catch { return []; }
};
const info = (f) => { try { const s = statSync(f); return { size: s.size, at: s.mtimeMs / 1000 }; } catch { return { size: 0, at: 0 }; } };

const count = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

function countLine(line, f) {
  if (!line.includes('"usage"') || !line.includes('"assistant"')) return;
  let d;
  try { d = JSON.parse(line); } catch { return; }
  const m = d.message, u = m?.usage;
  if (d.type !== "assistant" || !u || m.model === "<synthetic>") return;
  const out = count(u.output_tokens), hit = count(u.cache_read_input_tokens);
  const all = out + hit + count(u.input_tokens) + count(u.cache_creation_input_tokens);
  // One reply spans several log lines that repeat its usage: count only the change.
  const i = f.seen.findIndex((x) => x[0] === m.id);
  const old = i < 0 ? [m.id, 0, 0, 0] : f.seen.splice(i, 1)[0];
  f.all += all - old[1]; f.out += out - old[2]; f.hit += hit - old[3];
  f.seen.push([m.id, all, out, hit]);
  if (f.seen.length > 20) f.seen.shift();
}

function readNew(path, f, size, stop) {
  let fd;
  try { fd = openSync(path, "r"); } catch { return; }
  try {
    let len = 4 << 20;
    while (f.off < size && performance.now() < stop) {
      const buf = Buffer.allocUnsafe(Math.min(len, size - f.off));
      const got = readSync(fd, buf, 0, buf.length, f.off);
      const end = buf.subarray(0, got).lastIndexOf(10);
      if (end < 0) { // a line longer than the chunk, or one still being written
        if (!got || f.off + got >= size) break;
        len *= 2;
        continue;
      }
      for (const l of buf.toString("utf8", 0, end).split("\n")) countLine(l, f);
      f.off += end + 1;
    }
  } finally { closeSync(fd); }
}

/**
 * Token totals for a session and its subagents, from the logs on disk.
 * Reads only bytes added since the last call and stops after `budget` ms, so a
 * gigabyte of logs is counted over several refreshes instead of freezing the line.
 */
export function sessionStats(path, now, cache, budget = 200) {
  if (typeof path !== "string" || !path.endsWith(".jsonl")) return null;
  const st = cache.load("session", path) ?? {}, stop = performance.now() + budget;
  const subs = logsIn(path.slice(0, -6));
  const r = { all: 0, out: 0, hit: 0, working: 0, bytes: 0, read: 0 };
  let changed = false;
  for (const p of [path, ...subs]) {
    const { size, at } = info(p);
    if (!st[p] || size < st[p].off) st[p] = { off: 0, all: 0, out: 0, hit: 0, seen: [] };
    const f = st[p], from = f.off;
    if (size > f.off) readNew(p, f, size, stop);
    changed ||= f.off !== from;
    r.all += f.all; r.out += f.out; r.hit += f.hit; r.bytes += size; r.read += f.off;
    if (p !== path && now - at < 60) r.working++; // its log moved in the last minute
  }
  if (changed) cache.save("session", path, st);
  return r.bytes ? r : null;
}
