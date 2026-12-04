# usage-forecast

A live "weather report" above the prompt: how full Claude's memory is, and how much of your usage limits you've used.

![The usage-forecast band above the Claude Code prompt](images/band.png)

## How to read it

**Line 1: the context window** (how much room is left before Claude compacts this conversation)

| Part | Meaning |
|---|---|
| `◆ Opus 5.5 high` | The model answering you, and its effort (how hard it thinks): the level you set, from the session's start, then the level each reply really ran at. `xhigh` and `max` are amber: they use your limits faster. |
| `☀ Fair` | The forecast: how close the next compaction is (see below). |
| `20%`  `81.8k / 400k` | Tokens used out of the auto-compact window (`/autocompact`, your settings, your account or the model; else the model's whole window). Claude compacts a little before its end: it keeps a buffer (33k) free to write the summary, so 400k compacts at 367k, about 92%. A token is a small piece of text, about ¾ of a word. With auto-compact off: out of the model's whole window, and `no auto-compact`. |
| `▁▁▂▂▃▆······` | A chart of the last 12 turns, on the same scale. Dots are turns not taken yet. |
| `▲ +1.8k last turn` | What your last turn added. `▼ −N compacted · +0.4%` means a compaction shrank it; the % is what the compaction itself cost of your Session limit. |
| `compacts in 24 turns` | At the pace your recent turns grew, how many more until it compacts (at 367k, not 400k; red at `next turn`). Shown once two turns have grown. |
| `⑂ 2` | Only when there's no room for the agents line: how many agents you have. |

| Forecast | Of the auto-compact window |
|---|---|
| ☀ Fair | under 25% |
| ☁ Clouds gather | under 50% |
| ☂ Rain likely | under 75% |
| ☇ Storm warning | under 90% |
| ↯ Compaction ahead | 90% and up (`Window full soon` with auto-compact off) |

**Line 2: your agents** (only while there are any)

| Part | Meaning |
|---|---|
| `⑂ 2 agents (1 running)` | Subagents, teammates and workflow agents of this session. `in background` when all of them run in the background. |
| `● Explore·Haiku 5.5 low +0.3%` | One agent: its state, type, the model it actually ran on, its effort, and what it used of your Session (5-hour) limit. |
| `+3 more` | The agents that didn't fit. |

States: `●` running, `✓` done, `✗` failed (red) or stopped (grey), `⏸` a teammate waiting for a message, `⟲` it compacted its own chat. A workflow's agents show as one `workflow ×N`. Finished agents stay until your next turn starts.

While you view an agent's transcript (← for agents), the line becomes one row per agent, with `▸` on the one you're viewing.

**Then your usage limits** (the same bars as `/usage`)

| Part | Meaning |
|---|---|
| `Session` / `Week` / `Spend` | Your 5-hour limit, your weekly limit, and a company gateway's spend limit if you have one. |
| The bar | Orange: how much of the limit is used (all sessions, claude.ai too). The whole bar turns amber at 75% and red at 90%. |
| `│` in the bar | The pace mark, on Week and Fable: how far through its window the limit is. Fill past the mark means you're using it faster than it refills. Session has none: five hours pass fast, and its reset time is right there. |
| `95%` | How much of that limit you've used. `over by 4%` past 100%. |
| `▲ +0.2% last` | What your last turn used, agents included. It keeps growing while that turn's background agents still work. |
| `+1.2% now` | What the running turn has used so far, agents included (only while Claude works). |
| `Σ +6.2%` | Faint: what this whole session has used of that limit, agents included. It starts over after `/clear` or `/resume`, and when that limit resets. |
| `37m → 6:30pm` | Time left until the limit resets, then the clock time. |
| `└ Fable` | Your Fable limit, the same figure as `/usage` and claude.ai: how much of Fable's own weekly allowance you've used, with its own pace mark and reset. `+6% now` / `▲ +6% last` is what a turn used of it, `Σ` the session's total; a turn that used no Fable shows neither. |

The figures line up in columns from row to row. In a narrow terminal, whole pieces drop out (the reset time shortens, then goes, then `Σ`, then `last`, each on every row together) so the label, bar and figure always fit.

## Install

```sh
claude plugin install usage-forecast --marketplace 1dohn/claude-code-mods
```

More ways (inside Claude Code, older versions): see the [main README](../README.md#install).

## Develop

```sh
claude plugin validate .
claude plugin test .
npx -p typescript tsc -p .   # type check
```

- `hooks/weather.ts`: formatting helpers (no Claude Code calls, easy to test).
- `hooks/rows.ts`: the limit rows (Session, Week, Fable, Spend) as pieces of text, also pure.
- `hooks/register.tsx`: the hooks and the band above the prompt.
- After a change, `/reload-plugins` in each open session picks it up (no restart).
- `types/index.d.ts`: the shape of the saved state.
- `tools/band.ts` + `tools/band.py`: redraw the picture above from the real code (see the head of `band.ts`).

## Limits

- The limit bars need a Claude subscription login. With an API key they stay hidden.
- **Effort before a reply.** Claude Code doesn't tell a mod the effort, so until a reply runs the band reads what you set: `CLAUDE_CODE_EFFORT_LEVEL`, a typed `/effort max`, or the level saved for the model. It can't see `claude --effort …`, a slider pick for "this session only", or a model's default when you saved no level (then it stays blank): those show at the next reply. After a one-turn raise (ultrathink, a skill) that turn's level stays until your next message.
- Limits come in whole points, so a small turn often reads `<1%`.
- It only counts Claude Code on this computer. Using claude.ai or another computer at the same time makes the per-turn figures read a little high, but never more than the whole account moved (plus 1 point, since readings are whole points).
- **How fresh the bars are.** While Claude works, the % is one reply behind: Claude Code reads it as each reply starts, before that reply is counted. Within a minute after a turn or an agent's run ends, the mod asks your account itself (the same usage answer `/usage` reads, with your login) and puts Session, Week and Fable right. That answer counts claude.ai and other computers too.
- The account is asked at session start, after your turns and after an agent's run, at most once a minute on this computer: every open session shares one answer. A turn that ends sooner is caught up within two minutes.
- Claude Code doesn't pass a mod the Fable limit, so it comes from that answer alone. If the mod can't ask (a company gateway, no login, extra traffic switched off), the row shows the mod's own count instead: what Fable replies cost this week on this computer, in Week points, with the other models as a faint shadow up to Week's figure. That count starts the day the mod is installed (`since Sat` until the week resets), leaves out claude.ai and other computers, and never reads higher than Week.

## Details

- **Updates:** after every reply from Claude, even mid-turn. The countdown ticks once a minute while idle. The chart and "last turn" figures move once per finished turn of yours. Turns cancelled before any reply don't count.
- **Agents' share:** each reply's cost goes to the agent (or you) that asked for it. Two replies landing at the same moment can swap owners; the totals stay exact. Claude Code's own background work (compaction, memory) counts as yours.
- **Several sessions at once:** the bars are the whole account's, and an idle session's bars follow what the others read within a minute. The `now` / `last` figures show *this session's* share, not the whole account's. The mod learns how many % each $1 of usage costs, then multiplies by what this session spent. Until it has learned that (each limit needs $1 spent and 2 points moved), it shows the account's change instead.
- **Messages you may see:**
  - `waiting for first reply`: a new session, before Claude has answered.
  - `measuring…`: right after a compaction, `/clear` or `/resume`, until the next reply.
  - `↺ reset now` / `↺ reset last`: the limit reset during that turn.
  - `window reset`: the limit's reset time has passed, until a new reading arrives.
  - `↻ switched from Opus 5.5`: the model changed (`/model`, or an automatic fallback). Stays until one whole turn has run on the new model. Helper agents' models never count.
- **New session:** the bars show the last readings saved by an earlier session until Claude replies.
- **`/clear` and `/resume`:** agents still running stay listed until they finish; finished ones go. The `Σ` totals start over.
- **`/logout`**, or switching to an API key, hides the bars and deletes the saved readings and Fable counts.
