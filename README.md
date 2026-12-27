# am-i-cooked 🍳

**Your Claude Code status line should answer one question: are you going to run out before the reset?**

Most show a percentage and leave you to do the maths. This one does the maths.

![am-i-cooked in three sessions: not cooked, getting cooked, and cooked](https://raw.githubusercontent.com/myselfshravan/am-i-cooked/main/assets/demo.svg)

```sh
npx @shravanrevanna/am-i-cooked init
```

That's it. No dependencies, no API key, no network calls. Needs Node 18.17 or newer.

Just want a look first? `npx @shravanrevanna/am-i-cooked demo` changes nothing.

## What it tells you

- **Whether you'll make it.** `runs out in ~1h19m` appears only when your pace so far would hit the limit before the reset.
- **When it resets, in real time.** `resets Sun 7:30pm` when it's days away, `resets 7:30pm (4h22m)` today, `resets in 22m` at the end.
- **How full the conversation is**, against the point where Claude Code compacts it for you.
- **How long your prompt cache stays warm.** `cache 41m left` counts down, turns yellow near the end, then says how many tokens your next message will reload.
- **What the session really used.** Total, written and cached tokens, subagents included.
- **Whether subagents are still working** in the background.
- **How big the chat is on your disk.** `7.1MB on disk` is its saved history, subagents included.

Colour means something: green is fine, yellow and orange mean watch it, red means act. Warnings stay hidden until they matter. In a narrow window the bars shrink first, then the least important details go.

Git counts: `+` staged, `~` changed, `?` untracked, `!` conflicts, `↑` to push, `↓` to pull.

## Make it yours

Create `~/.claude/am-i-cooked.json` with only what you want to change:

```json
{
  "theme": "ocean",
  "clock": "24h",
  "bar": "block",
  "rows": [
    ["model", "folder", "git"],
    ["week", "fiveHour"],
    ["context", "cache"]
  ]
}
```

| Setting | Options |
|---|---|
| `theme` | `neon`, `ember`, `ocean`, `mono`, `light` |
| `bar` | `line`, `block`, `dots`, `ascii` |
| `clock` | `12h`, `24h` |
| `color` | `auto`, `truecolor`, `256`, `none` |
| `rows` | any order of `model` `folder` `git` `pr` `agent` `cost` `vim` `week` `fiveHour` `context` `cache` `tokens` `agents` `log` |

Changes show up on the next refresh. A typo shows a message in the status line and never breaks it.

![The five themes](https://raw.githubusercontent.com/myselfshravan/am-i-cooked/main/assets/themes.svg)

## Why does it say 58% when I've only used 232k of a 1M model?

Because Claude Code measures the percentage against the point where it will **auto-compact** your conversation, not against the model's full window. It has done this since v2.1.336.

On current 1M models that point is 400k by default, so 232k is 58%, not 23%. To make that visible, the line shows `[232k/400k]`.

| You want to | Do this in Claude Code |
|---|---|
| See your current setting | `/autocompact` |
| Use the whole 1M window | `/autocompact 1M` |
| Pick your own point | `/autocompact 500k` |

A bigger window isn't free. Every step re-reads the whole conversation, so long sessions use up your limits faster.

Claude Code reports the percentage but not the limit behind it, so the second number is worked out from the other two and can be slightly off with an unusual setting. Early in a session there isn't enough to go on, so you only see the tokens used, like `[20k]`. More in the Claude Code docs: [status line](https://code.claude.com/docs/en/statusline), [context and auto-compact](https://code.claude.com/docs/en/model-config).

## Good to know

- **Limits need a Claude subscription.** Claude Code only reports them for subscription plans. On an API key you get an estimated session cost instead.
- **The forecast is a straight line** from your average pace in the current window. It can't know you're about to take a lunch break.
- **Total tokens climb fast**, because every step re-reads the conversation. Most of that is cached, which is much cheaper.
- **Right after a weekly reset** it shows 0% and assumes the next reset is 7 days later, until Claude replies once.
- **Everything stays on your machine.** It reads Claude Code's status data, your local session logs and `git status`. Small caches live in `~/.claude/am-i-cooked`.

## Uninstall

```sh
npx @shravanrevanna/am-i-cooked uninstall
```

This puts back whatever status line you had before. To update, run `npx @shravanrevanna/am-i-cooked@latest init`.

## Hacking on it

There is no build step. Clone it, then `node bin/am-i-cooked.mjs init` installs your copy.

```sh
npm test         # everything, including install and uninstall in a sandbox
npm run demo     # preview your changes
npm run shots    # redraw the README images from real output
```

Each piece of the line is one small function in [`src/segments.mjs`](src/segments.mjs) that returns its text and a priority. Add a function there and its name works in `rows`. Themes are in [`src/themes.mjs`](src/themes.mjs).

MIT © [Shravan](https://github.com/myselfshravan)
