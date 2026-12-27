import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { strip, width } from "../src/ansi.mjs";
import { defaults, resolve } from "../src/config.mjs";
import { contextLimit, duration, percent, resetText, tokens } from "../src/format.mjs";
import { parseStatus } from "../src/git.mjs";
import { forecast, mergeLimits, WEEK } from "../src/limits.mjs";
import { render } from "../src/render.mjs";
import { samples } from "../src/sample.mjs";
import { sessionStats } from "../src/session.mjs";
import { store } from "../src/store.mjs";
import { themes } from "../src/themes.mjs";

const cli = fileURLToPath(new URL("../bin/am-i-cooked.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "am-i-cooked test ")); // the space is deliberate
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const sandbox = () => { const dir = join(root, String(n++)); mkdirSync(dir); return { ...process.env, CLAUDE_CONFIG_DIR: dir, COLUMNS: "100", COLORTERM: "truecolor", NO_COLOR: "" }; };
const at = (...a) => new Date(...a).getTime() / 1000;
const sunday = at(2026, 11, 27, 19, 30);
const H = 3600, D = 86400;
const plain = (d, o) => strip(render(d, o));

test("numbers and durations stay short", () => {
  assert.deepEqual([950, 44000, 999600, 4.3e6, 4e6, 1.24e9].map(tokens), ["950", "44k", "1M", "4.3M", "4M", "1.2B"]);
  assert.deepEqual([45, 22 * 60, 4 * H + 5 * 60, 21 * H + 60, 2 * D, 3 * D + 4 * H].map(duration), ["45s", "22m", "4h05m", "21h", "2d", "3d4h"]);
});

test("reset text adapts to how far off it is", () => {
  assert.equal(resetText(sunday, sunday - 3 * D), "resets Sun 7:30pm");
  assert.equal(resetText(sunday, sunday - 4 * H), "resets 7:30pm (4h)");
  assert.equal(resetText(sunday, sunday - 22 * 60), "resets in 22m");
  assert.equal(resetText(sunday + WEEK, sunday + 60), "resets next Sun 7:30pm");
  assert.equal(resetText(at(2026, 11, 28, 0, 0), at(2026, 11, 27, 20, 0)), "resets 12am (4h)");
  assert.equal(resetText(sunday, sunday - 4 * H, "24h"), "resets 19:30 (4h)");
});

test("forecast warns only when the limit runs out before the reset", () => {
  const w = (used, elapsed) => forecast({ used_percentage: used, resets_at: sunday + WEEK - elapsed }, WEEK, sunday);
  assert.equal(w(30, 3.5 * D).runsOut, null);
  assert.equal(Math.round(w(60, 3 * D).runsOut / D), 2);
  assert.equal(w(20, 0.1 * D).runsOut, null, "too early to judge");
  assert.equal(w(100, 3 * D).level, "act");
  assert.equal(forecast({}, WEEK, sunday), null);
});

test("saved limits fill gaps and roll over after a reset", () => {
  const cache = store(sandbox());
  mergeLimits({ seven_day: { used_percentage: 48, resets_at: sunday } }, sunday - H, cache);
  assert.equal(mergeLimits(undefined, sunday - 60, cache).seven_day.used_percentage, 48);
  assert.deepEqual(mergeLimits({}, sunday + 60, cache).seven_day, { used_percentage: 0, resets_at: sunday + WEEK });
  assert.equal(mergeLimits({ seven_day: { used_percentage: 2, resets_at: sunday + WEEK } }, sunday + H, cache).seven_day.used_percentage, 2);
  assert.equal(mergeLimits({}, sunday + 3 * WEEK, cache).seven_day, undefined);
});

test("a window the plan doesn't have is never borrowed", () => {
  const cache = store(sandbox()), five_hour = { used_percentage: 30, resets_at: sunday + 2 * H }, seven_day = { used_percentage: 50, resets_at: sunday + D };
  mergeLimits({ five_hour }, sunday, cache);
  assert.deepEqual(mergeLimits({ seven_day }, sunday, cache), { seven_day });
  assert.deepEqual(mergeLimits(undefined, sunday, cache), { five_hour, seven_day }, "a session with no limits yet still borrows");
});

test("a quiet session shows the newest figure for the same window only", () => {
  const cache = store(sandbox()), week = (used, resets_at = sunday) => ({ seven_day: { used_percentage: used, resets_at } });
  const used = (own, now) => mergeLimits(own, now, cache).seven_day.used_percentage;
  assert.equal(used(week(53), sunday - H), 53);
  assert.equal(used(week(34), sunday - H), 53);
  assert.equal(used(week(34, sunday + 1), sunday - H), 53, "a second of drift is the same window");
  assert.equal(used(week(55), sunday - H), 55);
  assert.equal(used(week(2, sunday + WEEK), sunday + H), 2, "last week's figure does not carry over");
});

test("git status is parsed", () => {
  const g = parseStatus("# branch.oid abcdef1234\n# branch.head main\n# branch.ab +2 -1\n1 M. x\n1 .M y\n1 MM z\n? new\nu UU c\n");
  assert.deepEqual(g, { branch: "main", ahead: 2, behind: 1, staged: 2, changed: 2, untracked: 1, conflicts: 1 });
  assert.equal(parseStatus("# branch.oid abcdef1234\n# branch.head (detached)\n").branch, "@abcdef1");
});

const reply = (id, out, hit = 100) => JSON.stringify({ type: "assistant", message: { id, model: "m", usage: { input_tokens: 1, output_tokens: out, cache_creation_input_tokens: 10, cache_read_input_tokens: hit } } }) + "\n";

test("session tokens: repeated lines, subagents, appends, partial lines, rewrites", () => {
  const env = sandbox(), cache = store(env), log = join(env.CLAUDE_CONFIG_DIR, "s.jsonl"), now = Date.now() / 1000;
  const get = () => { const { all, out, hit, working } = sessionStats(log, now, cache); return { all, out, hit, working }; };
  writeFileSync(log, reply("a", 5) + reply("a", 20) + '{"type":"user"}\nnot json "usage" "assistant"\n');
  assert.deepEqual(get(), { all: 131, out: 20, hit: 100, working: 0 });
  const next = reply("b", 7);
  appendFileSync(log, next.slice(0, 30));
  assert.equal(get().out, 20, "a half-written line waits");
  appendFileSync(log, next.slice(30));
  assert.equal(get().out, 27);
  mkdirSync(join(env.CLAUDE_CONFIG_DIR, "s", "subagents"), { recursive: true });
  writeFileSync(join(env.CLAUDE_CONFIG_DIR, "s", "subagents", "x.jsonl"), reply("c", 3));
  assert.deepEqual(get(), { all: 131 + 118 + 114, out: 30, hit: 300, working: 1 });
  writeFileSync(log, reply("z", 1));
  assert.equal(get().out, 4, "a rewritten log is recounted");
  assert.equal(sessionStats("/nope/x.jsonl", now, cache), null);
});

test("every width fits, in every theme and bar style", () => {
  for (const s of Object.values(samples(sunday)))
    for (let columns = 40; columns <= 200; columns += 3)
      for (const bar of ["line", "ascii"])
        for (const row of render(s.d, { now: sunday, facts: s.facts, config: { ...defaults, bar }, env: { COLUMNS: columns, COLORTERM: "truecolor" } }).split("\n"))
          assert.ok(width(row) <= columns - 4, `${columns}: ${strip(row)}`);
  for (const theme of Object.keys(themes)) assert.doesNotThrow(() => render(samples().busy.d, { config: { ...defaults, theme }, facts: samples().busy.facts }));
});

test("bars line up and the model comes first", () => {
  const { d, facts } = samples(sunday).busy;
  const rows = plain(d, { now: sunday, facts, env: { COLUMNS: 120 } }).split("\n");
  assert.match(rows[0], /^Opus 5\.6 high {4}rocketship {2}feat\/warp-drive/);
  assert.equal(rows[1].indexOf("="), rows[2].indexOf("="));
  assert.equal(rows[1].indexOf("%"), rows[2].indexOf("%"));
});

test("context limit is worked out from the rounded percentage", () => {
  const of = (used, pct, size = 1e6) => contextLimit(used, pct, size);
  // Real numbers from Claude Code sessions on a 1M model with the default auto-compact window.
  for (const [used, pct] of [[235264, 59], [318596, 80], [109952, 27], [232000, 58]]) assert.equal(of(used, pct), 400000);
  assert.equal(of(111086, 11), 1e6, "measured against the full window");
  assert.equal(of(50000, 25, 200000), 200000);
  assert.equal(of(20000, 5), null, "too early to tell");
  assert.equal(of(0, 0), null);
  assert.equal(of(null, 40), null);
});

test("context shows used/limit, or just used when the limit is unknown", () => {
  const show = (pct, used) => plain({ context_window: { used_percentage: pct, total_input_tokens: used, context_window_size: 1e6 } },
    { now: sunday, facts: { git: null, session: null, limits: {} }, env: { COLUMNS: 120 } }).split("\n")[1];
  assert.match(show(61, 246000), / 61% {2}\[246k\/400k\]$/);
  assert.match(show(5, 20000), / 5% {2}\[20k\]$/);
});

test("the chat's size on disk is shown, and nothing nags about compacting", () => {
  const { d, facts } = samples(sunday).cooked;
  const show = (bytes) => plain(d, { now: sunday, facts: { ...facts, session: { ...facts.session, bytes, read: bytes } }, env: { COLUMNS: 140 } });
  assert.match(show(246e6), /cached {2}246MB on disk/);
  assert.match(show(7.1e6), /cached {2}7\.1MB on disk/);
  const { d: b, facts: f } = samples(sunday).busy; // its week row is too long here, which must not hide this
  assert.match(plain(b, { now: sunday, facts: f, env: { COLUMNS: 100 } }), /43MB on disk/);
  assert.match(show(1.12e9), /cached {2}1\.1GB on disk/);
  assert.doesNotMatch(show(246e6), /\/compact/);
});

test("cache timer counts down, warns, then says what a reload costs", () => {
  const show = (prompt_cache, size = 158000) => plain({ prompt_cache, context_window: { used_percentage: 40, total_input_tokens: size } },
    { now: sunday, facts: { git: null, session: null, limits: {} }, env: { COLUMNS: 120 } }).split("\n")[1];
  const warm = (left, ttl) => show({ warm: true, ttl, expires_at: sunday + left });
  assert.match(warm(2500, "1h"), / {2}cache 41m left$/);
  assert.match(warm(200, "1h"), /cache expires in 3m$/);
  assert.match(warm(200, "5m"), /cache 3m left$/);
  assert.match(warm(40, "5m"), /cache expires in 40s$/);
  assert.match(warm(-5, "1h"), /cache expired, next msg reloads 158k$/);
  assert.match(show({ warm: false, expires_at: null }, 9000), /cache expired$/);
  assert.doesNotMatch(show(undefined), /cache/);
});

test("one long row does not cost the others their details", () => {
  const { d, facts } = samples(sunday).busy;
  const minor = { ...defaults, rows: [["week", "fiveHour"], ["fiveHour"]] };
  const rows = plain(d, { now: sunday, facts, config: minor, env: { COLUMNS: 90 } }).split("\n");
  assert.doesNotMatch(rows[0], /resets 9:/);
  assert.match(rows[1], /resets 9:\d\dpm/);
});

test("long names are cut, never overflow", () => {
  for (const columns of [24, 40, 60]) for (const display_name of ["m".repeat(90), "日本語".repeat(20)])
    for (const row of render({ model: { display_name } }, { facts: { limits: {} }, env: { COLUMNS: columns, COLORTERM: "truecolor" } }).split("\n"))
      assert.ok(width(row) <= columns - 4, strip(row));
});

test("100% only ever means the limit is hit", () => {
  assert.deepEqual([99.6, 100, 104, -5, 0.4].map(percent), ["99%", "100%", "104%", "0%", "0%"]);
});

test("missing and odd data never throws", () => {
  const env = sandbox();
  for (const d of [{}, null, [], "x", { model: null, context_window: { used_percentage: null }, rate_limits: null, prompt_cache: {}, cost: null },
    { workspace: { current_dir: 5 }, model: { display_name: 7 }, transcript_path: 9, rate_limits: { five_hour: {} } }])
    assert.ok(plain(d, { env }).length > 0);
});

test("names cannot inject terminal codes", () => {
  const out = render({ cwd: "/x/a\x1b]0;pwned\x07b", model: { display_name: "M\x1b[2J" } }, { env: sandbox(), facts: { git: { branch: "x\x1b[31m\u202e" }, session: null, limits: {} } });
  assert.doesNotMatch(out, /\x1b\]|\x1b\[2J|\x1b\[31m|\x07|\u202e/);
});

test("colour follows the terminal", () => {
  const { d, facts } = samples().calm;
  assert.doesNotMatch(render(d, { facts, env: { NO_COLOR: "1" } }), /\x1b/);
  assert.match(render(d, { facts, env: {} }), /38;5;/);
  assert.match(render(d, { facts, env: { COLORTERM: "truecolor" } }), /38;2;/);
});

test("config: valid settings apply, bad ones are reported", () => {
  const ok = resolve({ theme: "ocean", rows: [["week"], ["model"]] });
  assert.deepEqual([ok.config.theme, ok.config.rows, ok.problems], ["ocean", [["week"], ["model"]], []]);
  assert.equal(resolve({ theme: "nope" }).config.theme, "neon");
  assert.match(resolve({ rows: [["wat", "model"]] }).problems[0], /unknown segment "wat"/);
  assert.match(resolve({ theme: "constructor" }).problems[0], /theme must be/);
  assert.match(resolve({ constructor: 1 }).problems[0], /unknown setting "constructor"/);
  assert.match(resolve({ rows: [] }).problems[0], /rows is empty/);
  assert.equal(resolve([]).problems.length, 1);
});

const run = (env, ...args) => execFileSync(process.execPath, [cli, ...args], { env, encoding: "utf8", input: "" });

test("install and uninstall round-trip, even run twice", () => {
  const env = sandbox(), file = join(env.CLAUDE_CONFIG_DIR, "settings.json");
  const before = { model: "opus", statusLine: { type: "command", command: "old thing" }, env: { A: "1" } };
  writeFileSync(file, JSON.stringify(before));
  run(env, "init"); run(env, "init");
  const s = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(s.model, "opus");
  const out = spawnSync(s.statusLine.command, { shell: true, env, input: '{"model":{"display_name":"Opus"}}', encoding: "utf8" });
  assert.match(strip(out.stdout), /^Opus/, out.stderr);
  run(env, "uninstall");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), before);
  assert.ok(!existsSync(join(env.CLAUDE_CONFIG_DIR, "am-i-cooked", "app")));
});

test("install copes with symlinks, permissions, a BOM, and running from the installed copy", { skip: process.platform === "win32" }, () => {
  const env = sandbox(), file = join(env.CLAUDE_CONFIG_DIR, "settings.json"), real = join(env.CLAUDE_CONFIG_DIR, "dotfiles.json");
  writeFileSync(real, "\uFEFF" + '{"model":"opus"}', { mode: 0o600 });
  symlinkSync(real, file);
  run(env, "init");
  execFileSync(process.execPath, [join(env.CLAUDE_CONFIG_DIR, "am-i-cooked", "app", "bin", "am-i-cooked.mjs"), "init"], { env });
  assert.ok(lstatSync(file).isSymbolicLink());
  assert.equal(statSync(real).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(real, "utf8")).model, "opus");
  run(env, "uninstall");
  assert.deepEqual(JSON.parse(readFileSync(real, "utf8")), { model: "opus" });
});

test("command line options work in any order", () => {
  const env = sandbox();
  assert.equal(run(env, "--theme", "ember", "demo"), run(env, "demo", "--theme", "ember"));
  assert.equal(spawnSync(process.execPath, [cli, "demo", "--theme"], { env }).status, 1);
  assert.doesNotMatch(run({ ...env, NO_COLOR: "1" }, "demo"), /\x1b/);
});

test("install works with no settings, and refuses broken ones", () => {
  const fresh = sandbox(), file = join(fresh.CLAUDE_CONFIG_DIR, "settings.json");
  run(fresh, "init"); run(fresh, "uninstall");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), {});
  writeFileSync(file, "{ nope");
  const r = spawnSync(process.execPath, [cli, "init"], { env: fresh, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.equal(readFileSync(file, "utf8"), "{ nope");
});

test("uninstall leaves someone else's status line alone", () => {
  const env = sandbox(), file = join(env.CLAUDE_CONFIG_DIR, "settings.json");
  run(env, "init");
  writeFileSync(file, '{"statusLine":{"type":"command","command":"theirs"}}');
  run(env, "uninstall");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).statusLine.command, "theirs");
});

test("render always exits 0 with output", () => {
  const r = spawnSync(process.execPath, [cli, "render"], { env: sandbox(), input: "garbage", encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^am-i-cooked: /);
});
