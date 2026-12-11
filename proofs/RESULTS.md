# Hidden rules of the three mods: proved, or broken

A hidden rule (invariant) is something the code relies on but never states or checks.
Run everything: `sh proofs/run.sh` (ends with 0 only if every proof holds).

**Result words**
- **proved**: a Lean theorem, checked by Lean's kernel, for every input of the model.
- **all states**: TLC walked every reachable state of the TLA+ model (its bounds are in the `.cfg`).
- **all cases**: a `conform/` script ran the REAL code on every case of a closed set.
- **broken → fixed**: a counterexample, replayed on the real code; a test fails before the fix and passes after.
- **by design**: the rule as first written is false, and the code means it; the true rule is proved instead.
- **broken, left open**: a real counterexample, not fixed: the reason is in the row.
- **read**: checked by reading the code. No machine checked it: weaker than the rest.
- **seeds**: the REAL office ran seeded days with the rule checked every tick (`conform/pixel-office-sim.ts`: hostile
  days; `pixel-office/tools/fuzz.ts`: 100 days). A search, not a proof: it says "Not proved".
- **model only**: the model breaks the rule, the real code was never seen to.
- **assumption**: a fact about the engine, the terminal or the clock. It cannot be proved from this code.

A proof tool proves its model, not the TypeScript. What ties each model to the code is in the "How" column:
`conform` = the real function was run against the model on every case; `replay` = the counterexample was run on
the real code. Numbers are whole tenths or integers in the models, not JS floats.

Files: `W` = usage-forecast/hooks/weather.ts, `R` = rows.ts, `S` = state.ts, `L` = line1.ts, `G` = register.tsx, `P` = producer-tag/hooks/register.ts;
pixel-office files by name.

## producer-tag (16)

| Id | Rule | Relies on | How | Result |
|---|---|---|---|---|
| pt-P1 | only the latest finish timer can play | P:142 | TLA+ `Tag` (OneTimer) | all states |
| pt-P2 | two plays from one window are 4 s apart | P:114 | TLA+ `Tag` (Apart), Lean `plays_are_apart`, replay | **broken → fixed**: two alerts at one moment both passed the check (it waits between check and record). Fix: `play` runs one at a time. Test "alerts that arrive at the same moment play once" |
| pt-P3 | "done" plays only after 10 s of work, or an unknown start | P:146 | Lean `finish_plays_iff` | proved |
| pt-P4 | the work's start is unknown only at load or after a settled finish | P:200 | TLA+ `Tag` (StartKnown) | all states |
| pt-P5 | a main turn start cancels a pending finish; agent turns do not | P:180, 198 | TLA+ `Tag` (OneTimer) | all states |
| pt-P6 | "waiting" = a one-time cron, a waited-on task, a busy teammate | P:163-170 | read | by design: a subagent task the agent list does not name counts as Claude's own (quiet). Only a plugin's own agent is left out |
| pt-P7 | a recorded time in the future, or never, does not mute | P:104 | Lean `future_never_mutes`, `never_never_mutes` | proved |
| pt-P8 | mute rules by kind: ask (own 4 s, any relay 10 s), relay (any play 4 s), done (own 4 s) | P:113-118 | Lean `done_muted`, `relay_muted`, `ask_muted`, replay | **broken → fixed**: the later of two times was checked, so a stored time ahead of now hid this window's own play (`old_relay_break`). Fix: each time checked alone. Test "a recorded time ahead of now does not hide this window's own last play" |
| pt-P9 | the shared last-play time never goes back | P:124 | TLA+ `TagStore` (open) | **broken, left open**: two windows' writes land in any order; the store has no compare-and-set. Harm: the stored time is off by one write's delay (ms) |
| pt-P10 | `mimeOf` returns one of 5 mime strings or undefined | P:59-60, 73 | replay | **broken → fixed**: `mimeOf('/a/b.constructor')` gave a function, `mimeOf('wav')` a mime. Fix: a Map, and a dot is needed. Test "knows the formats afplay plays" |
| pt-P11 | `sounds/tag.wav` exists and plays | P:3, 89 | – | assumption |
| pt-P12 | the module's state lives as long as the session | P:61-69 | – | assumption |
| pt-P13 | a failed stop plays without the waiting check; an agent's stop never cancels | P:191 | read | holds: `StopFailure` calls `finish` with no check (P:204); a Stop with `agent_id` returns before `cancelFinish` (P:193) |
| pt-P14 | no random pick | – | read | holds: no random call in the file |
| pt-P15 | `HOME` is set for a `~/` sound path (else the tag plays) | P:75 | read | holds: with no `HOME` the read fails and the bundled tag plays (test "a missing file plays the default tag" covers that path) |
| pt-P16 | a Stop's `block` is the answer of the hooks beneath | P:184 | – | assumption |

## usage-forecast (98)

| Id | Rule | Relies on | How | Result |
|---|---|---|---|---|
| uf-A1 | in one window, the shown % of a limit never goes down | W:256, S:161-175 | Lean `merge_same_window_never_down`, `merge_down_only_for_a_later_window`; TLA+ `Limits` (NeverDown), `Limits.late.broken`; test | **broken → fixed**: the merge never lowered a % in one window (proved), but `readUsage` took the engine's reading when it was over 1 point lower, and the engine's is from when the reply BEGAN: another session's 55% dropped to 31%. Fix: a lower reading in the same window is not taken, the higher stands. Test "a shown % never goes down in one window"; all 65 341 871 states with late readings (2 sessions, 3 clock steps, 4 points) |
| uf-A2 | the merged result does not depend on arrival order | S:204, 213 | Lean `merge_order_matters` (counterexample), `merge_order_free`; replay | **by design**: with reset times 25 min apart twice (10:00, 10:25, 10:50) the order changes the result (30% or 40%, replayed). Real reset times of one window are within seconds: then order does not matter (proved under `chains`) |
| uf-A3 | `mergeLimits` returns its first argument itself when nothing is taken; merging twice changes nothing | S:204, 216 | Lean `merge_keeps_own`, `merge_idempotent`, `takes_self` | proved |
| uf-A4 | a reading with no reset time never replaces one that has it; a "reset" reading is never taken over a held kind | W:254-255 | Lean `no_reset_never_replaces`, `reset_reading_never_taken`, `revived_never_taken` | proved |
| uf-A5 | stored values have their declared shape | G:152, 248… | – | assumption |
| uf-A6 | two sessions whose readings carry the same time end up agreeing | G:156, 283 | reasoned from `saveLimits`' strict `>`; TLA+ `Limits` has it as a reachable state | **broken, left open**: two readings in the same millisecond with different % never converge. Needs a stopped clock (tests); it ends at the next reading |
| uf-A7 | `limitsAt` is the time the held reading was taken | S:191, 204 | TLA+ `Limits.honest` (Honest), `Limits.honest.broken`; test | **broken → fixed**: `withReading` moved `limitsAt` to another session's time with nothing taken: an old 32% was then stored as read at the newer time. Fix: the time moves only when a reading is taken. Test "a reading is not passed off as newer than it is"; all 48 370 083 states with readings that are current when a reply ends. (The engine's own reading is older than its stamp: from when the reply began. An engine fact, see uf-A1) |
| uf-A8 | `limitsAt` never goes back | S:191 | TLA+ `Limits`, `Limits.honest` (AtNeverBack) | all states |
| uf-A9 | the store's `lastLimits` is the newest reading of any session | G:152-156 | TLA+ `Limits.store.open` (StoreNewest) | **broken, left open**: get then set with no compare-and-set: a slower session's older reading can land last. The store has no such call; the next reading or account answer heals it |
| uf-A10 | a stored time is never in the future | G:156, 251 | reasoned: every stored time is a `$.clock.now()` | **broken, left open**: only if the computer's clock is set back. The account is then not asked until the clock catches up |
| uf-A11 | at most one Fable row | R:262-269 | conform (600 seeded states × 181 widths: one Fable row at most) + read `limitRows` | read |
| uf-A12 | a window past its reset reads 0% with no reset time | W:157-165 | Lean `revived_is_fresh`, `revive_keeps_live` | proved |
| uf-A13 | the account is asked at most once a minute | G:237-253 | TLA+ `Ask.open` (OncePerMinute); replay tried | **broken, left open**: two sessions can both pass the check before either fetch lands (model). Not reproduced inside one session in the test harness (tried again Dec 11 2026: a turn's end with an agent's, and with the minute's ask); one session's asks now run one at a time (`askRuns`), so only the two-session case is left; one ask more a minute at worst |
| uf-A14 | readings come in whole points (the +1 slack) | W:299 | Lean `slack_is_a_point`, `share_capped` | proved: the turn's share is capped at what the account moved + 1 point, whatever the reading's decimals |
| uf-B1 | Σ is ≥ 0 or hidden | R:95 | Lean `total_not_negative` | proved |
| uf-B2 | `spent` never goes down | W:201 | Lean `spent_only_grows` | proved |
| uf-B3 | a total's start is ≤ `spent`, its Fable part ≥ 0 | R:78-84 | Lean `start_not_ahead` | proved |
| uf-B4 | a window reset is never counted as usage | R:78-81 | Lean `reset_marks_start` | proved |
| uf-B5 | one `rebaseTotals` call reaches its fixed point | G:57 | Lean `one_pass_was_not_enough`, `settle_is_fixed`; replay | **broken → fixed**: one call left a start unsettled in 3 cases (a new window's start got its % a save later). Fix: the rule runs until it settles. Test "one call settles a total's start, whatever it starts from" |
| uf-B6 | Fable's Σ counts Fable $ since its parent's start | R:47, 102 | test "Fable's session total starts over with the week" | **broken → fixed**: over a week reset the start kept the old week's Fable $ while the count started over: $12 of Fable spent, $2 counted. Fix: at the new window's first reading the Fable start is 0 again (`rebaseTotals`). Tests in `usage-forecast.test.tsx` (the helper test, and the "since" test now shows the new week's Σ) |
| uf-B7 | every state change goes through `save` | G:57 | read: `update($, weather` appears once, inside `save` (G:57) | read |
| uf-B8 | a total's starting % comes only from a fresh reading | R:70 | read `rebaseTotals` (`fair`); Lean `rule` keeps `pct` none unless `fair` | read |
| uf-B9 | /clear, /resume, logout and "no limits" empty the totals | S:517, 93 | read S:93, G:667 (`totalFrom: {}`), `rebaseTotals` with no limits | read |
| uf-B10 | a Fable kind never gets a total start | R:74 | read `rebaseTotals`: Fable kinds are skipped before the rule (R:74) | read |
| uf-B11 | a turn's share never exceeds what the account moved + 1, nor the window | W:299-300 | Lean `share_capped`, `share_capped_no_start`, `fable_part_under_parent` | proved |
| uf-C1 | `usageCells(pct, w)` is always `w` long | W:56-59 | Lean `cells_are_width`, `full_fits`; conform (123 041 cases, NaN too) | proved, all cases |
| uf-C2 | the bar's runs add up to exactly the bar width | W:543-572 | conform (36 890 bars) | all cases |
| uf-C3 | bar parts are rising | W:505, 538 | read `barParts`: each part's `to` is the one before plus a share ≥ 0 | read |
| uf-C4 | the pace cell is inside the bar | W:552-578 | Lean `pace_cell_inside`; conform (in uf-C2's bars) | proved |
| uf-C5 | the shown % and its color agree at 75 and 90 | R:159, 214 | replay | **broken → fixed**: the account's 89.96 printed "90%" in the color of under 90. Fix: `serverLimits` rounds to one decimal on reading. Test "rounds the account's answer…" |
| uf-C6 | "over by" shows a value above 0 | R:215 | replay | **broken → fixed** with uf-C5: 100.04 printed "over by 0%" |
| uf-C7 | "100%" is never printed before 100 | W:24, 36 | replay: `percentOf(199000, 200000)` = 100 | **by design**: plain rounding to a whole %, 99.5 and up reads 100 |
| uf-C8 | "-0" never reaches text | W:32, 36 | conform (every `fmtTokens` and `fmtPct` case) | all cases |
| uf-C9 | `fmtTokens` never prints "1000k" or "1000" | W:29-31 | conform (575 000 token counts); replay | **broken → fixed**: 999 950..999 999 printed "1000k". Fix: "1M" from 999 950. Test in "fmtTokens" |
| uf-C10 | no division by zero reaches text | W:23, 43 | read: each division is guarded (`window > 0`, `max <= 0`) | read |
| uf-C11 | `weatherFor` always finds a level | W:16 | Lean `level_total`; conform (5 101 values) | proved, all cases. `weatherFor(NaN)` throws: NaN cannot come from the engine's JSON |
| uf-C12 | the off-word replaces exactly the top level | W:17 | Lean `off_word_is_top`; conform | proved, all cases |
| uf-C13 | the sparkline glyph index is 0..7 | W:45-46 | Lean `spark_index` | proved |
| uf-C14 | `barWidth` is a whole number in 10..30 | R:107 | Lean `bar_width_range`; conform (406 widths) | proved, all cases |
| uf-D3 | `compactWindow ≤ window` when known | L:51 | read `compactOf` | **by design**: the mod shows what the engine sends; it never compares the two |
| uf-D4 | auto-compact off ⇒ no `compactWindow` | S:119-124 | Lean `off_has_no_window`; conform (the real `withCompact` = the model, every case of uf-I4) | proved, all cases |
| uf-D5 | auto-compact unknown counts as on for the words | L:49 | read L:49 | read |
| uf-D6 | the history holds 12 turns at most | W:`pushHistory`, S:`withTurnEnd` | seeds (`conform/usage-forecast-sim.ts`, every event) + read the `slice(-12)` | seeds |
| uf-D7 | a breakdown with no on/off flag keeps the old values | S:120, 137 | read `compactOf` (S:120), `readCompact`; test mock note in CLAUDE.md | read |
| uf-E1 | time left under a minute (or negative) is "<1m" | W:145 | Lean `under_a_minute`; conform (10 811 values) | proved, all cases |
| uf-E2 | `now` is a real clock time when limit rows are drawn | R:196, 208 | replay | **broken → fixed**: every usage read failing at the start, then an account answer: "20736d 12h" left. Fix: `withAnswer` and `withReading` set `now`. Test "the account's answer alone…" |
| uf-E3 | `fmtReset` is '' only for a bad date, and only then is "left" skipped | R:207-208 | read `fmtReset`, R:207-208 | read |
| uf-F1 | `setEffort` returns a level or null, never over the cap | W:110-121 | Lean `effort_under_cap`, `effort_is_a_level`; conform (the real `setEffort` = the model on all 9 072 cases) | proved, all cases |
| uf-F2 | env wins over typed, typed over saved; a bad env word gives null | W:116-117 | Lean `env_wins`, `typed_wins`, `other_env_names_none`; conform | proved, all cases |
| uf-F3 | the shown effort is ≤ `maxEffortLevel` | G:500 | read: a reply's own effort is shown as sent (G:506); the cap is applied only to the set level | read |
| uf-F4 | the effort names are a closed set | W:98 | – | assumption |
| uf-F5 | a `modelSettings` key matches the model id | W:110-112 | conform (`claude-x[1m]` reads the settings of `claude-x`) + read W:110 | read |
| uf-F6 | after a real model switch the effort is empty | S:271, G:576 | read `withModel` (G:100), conform's reachable states | read |
| uf-F7 | the settings are written when the command's `next` returns | G:585-593 | – | assumption |
| uf-F8 | a main reply with no effort clears it | G:500, 507 | read G:506-513 | read |
| uf-G1 | a limit row is never wider than the band | R:131-135 | conform (600 states × widths 20..200) | **broken, left open**: a row does not fit under 51 columns (the label, bar, % and reset time are never dropped). From 51 on: all cases. Claude Code's own band needs more room than that |
| uf-G2 | pieces drop in a fixed order | R:112, W:593-600 | conform | all cases (the 600 seeded states) |
| uf-G3 | if one row shows Σ (or `last`), every row that has one shows it | R:148-156 | conform | all cases (the 600 seeded states) |
| uf-G4 | a piece's text length is its width on screen | W:596 | – | assumption |
| uf-G5 | every `last` / Σ text starts with a 3-letter mark | R:125 | conform | all cases (the 600 seeded states) |
| uf-G6 | a piece shown at a higher level is never wider than the one it replaces | W:594-598 | conform | all cases (the 600 seeded states) |
| uf-H1 | a main `turn.start` comes before its steps and its end | S:445 | – | assumption |
| uf-H2 | agent events carry an id; an unknown id is an engine fork | G:`ensureLoop`, S:`withLoop` | read | read |
| uf-H3 | `session.start` runs once per load (one minute timer) | G:378 | – | assumption |
| uf-H4 | `switchSeen` ⇒ a switch note is held | S:422, 465 | conform (the real `withModel`, all 80 reachable states) | all cases |
| uf-H5 | "switched from X" never shows while the model is X | S:269, L:13 | conform (same); replay | **broken → fixed**: `/model opusplan` on Opus, resolving to Opus, showed "Opus 5.5 … switched from Opus 5.5". Fix: the note is dropped when the alias resolves to the model switched from. Test "an alias picked on the model it then resolves to leaves no note" |
| uf-H6 | agent `order` values are unique; each entry is placed once | W:382-389 | conform (2 000 seeded agent sets, cycles and lost parents too) | all cases |
| uf-H7 | at most 32 forks | S:`withLoop` | read (`slice(-MAX_FORKS)`); seeds (uf-I9) | seeds |
| uf-H8 | store writes between sessions lose no update | G:298-314 | TLA+ `Limits.store.open` | **broken, left open**: see uf-A9 |
| uf-H9 | nested state keeps its shape after a hot reload | G:398 | – | assumption |
| uf-H10 | the reading a turn's end shares is the one it then saves | G:553-557 | read G:553-557; TLA+ `Limits` models share and save as one step | read |
| uf-H11 | an account answer that is due comes | G:253 | read: `serverDue` is set at each turn end and cleared only by an ask that ran (G:259, 394) | read |
| uf-H12 | the instance id is unique and survives /clear | S:118, 492 | read S:118, S:498 | read |
| uf-H13 | the limit kinds are a closed set | R:265-271 | – | assumption |
| uf-I1 | the band holds the engine's auto-compact window: at rest after this session's `/autocompact` or `/config` change; another session's (or a hand edit's) within a minute | G:`readCompact`, its hooks, the minute timer | TLA+ `Compact` (AtRest), `Compact.nohooks.broken`; tests "a new auto-compact window shows at once…"; a live session (`/autocompact 120k`: `/ 120k` before any prompt) | **broken → fixed** (Dec 10 2026): nothing read the window after `/autocompact` or the `/config` toggle, only after the next turn (seen live: `/ 1M` after the command and a minute later). Fix: `command.run {autocompact}`, `config.set {autoCompact}`, and the minute timer read it |
| uf-I2 | an older read of the window never lands over a newer one | G:`compactRuns` | TLA+ `Compact.parallel.broken` (violated), `Compact` (holds); Lean `last_read_wins`; replay | **broken → fixed**: found by the model on the first fix: the minute's read answered before `/autocompact` and wrote after the command's own, putting the old window back until the next minute. Replayed (test "an older read of the auto-compact window never lands over a newer one"). Fix: reads run one at a time, in call order |
| uf-I3 | a window only while auto-compact is on | S:`compactOf`, `withCompact` | Lean `read_keeps_shape`; conform (closed set) and seeds | proved, all cases |
| uf-I4 | a read of the window writes nothing when nothing moved; a second read changes nothing | S:`withCompact` | Lean `read_twice`; conform (every reachable state × 10 breakdowns, the real function = the model) | proved, all cases |
| uf-I5 | the start estimate always has a figure | S:`readUsage`, `withFirst`, `withCompaction` | seeds | seeds |
| uf-I6 | a turn's spend start and Fable start are set together; limit starts only inside a turn | S:`withTurnStart`, `withTurnEnd`, `withoutLimits` | seeds; replay | **broken → fixed**: limits leaving mid-turn (`withoutLimits`) emptied only the Fable start: if they came back that turn, its Fable $ read 0. Fix: in a turn the Fable start is 0 (the count went with the limits). Test "limits that leave mid-turn keep the turn starts together" |
| uf-I7 | the last turn's start is held only between turns | S:`withTurnStart`, `withTurnEnd`, `withCleared` | seeds | seeds |
| uf-I9 | forks are unique, at most 32, and never an agent | S:`withLoop`, `withSpawn` | seeds | seeds |
| uf-I10 | agent `order` values stay unique through spawns, re-spawns and lookups | S:`nextOrder` | seeds | seeds |
| uf-I11 | 0 ≤ agents' spend ≤ own spend; a compaction's cost ≥ 0 | S:`credit`, `withCompaction` | seeds | seeds |
| uf-I12 | a turn's start leaves only running and waiting agents | S:`withTurnStart` | seeds | seeds |
| uf-I13 | every field is defined after any event, a hot reload of a state saved before the newest fields included | S:`reloaded` | seeds | seeds |
| uf-I14 | `/clear` and `/resume` keep exactly the account's fields (and the auto-compact window); the rest start over | S:`withCleared` | seeds (every field, at every /clear and /resume) | seeds |
| uf-I15 | line 1 never prints NaN, undefined, null or -0, and shows "a / b" exactly when the window is known | L:`line1` | seeds | seeds |
| uf-I16 | a main request writes nothing exactly when its model, the switch note and the effort stay (no redraw) | S:`withStep` | conform (every case: 252 states × 7 ids × 6 efforts) | all cases |
| uf-I17 | a compaction blanks the fill until a reply reports it | S:`withCompaction` | seeds | seeds |
| uf-I18 | "compacted" is shown only with a change | S:`withTurnEnd` | seeds | seeds |
| uf-I19 | in one window, a Session or Week % never goes down, through every event (readings, other sessions, the account, /clear, reloads) | S:`readUsage`, `withShared` | seeds (the real reducers; uf-A1 proves the merge) | seeds |
| uf-I20 | a limit with no reset time never goes down | S:`readUsage` | seeds | **by design**: with no reset time a drop may be a reset, so the engine's own reading is taken as it is. The true rule holds on the seeds: only the engine's own reading lowers it, never another session's or the account's |
| uf-I21 | the Fable limit never goes down in one window | S:`withAnswer` | seeds | **by design**: it is the account's newest answer as it stands (checked on the seeds); it never goes down only if the account's own % never does (an assumption) |
| uf-I22 | only `readCompact` writes the auto-compact fields | S:`withCompact`, G:`readCompact` | read: `withCompact` is called only there; `withFirst` no longer sets them; `withCleared` keeps them | read |
| uf-I23 | the window is read at start and hot reload, a turn's end, a model switch, a compaction, `/autocompact`, the `/config` toggle, and every minute | G:`readCompact` callers | read; tests | read |
| uf-I24 | the setting is saved when the command's `next` returns | G:`command.run`, `config.set` hooks | live session (`/autocompact 120k`: `/ 120k` at once) | assumption |
| uf-I25 | the real Fable bar is the account's figure plus the count since that answer: a number, never below the account's; with a rate it only grows between answers | R:`fableLive`, S:`withAnswer` (`fableFrom`) | seeds (`conform/usage-forecast-sim.ts`, every event); test (seeded property, 150 sessions × 60 events) | **broken → fixed** (Dec 11 2026): the bar was the account's figure alone, asked between turns, so it stood still through a turn while "+N% now" grew; now live, and the account is asked each minute while a turn runs |

## pixel-office: world and drawing (70)

| Id | Rule | Relies on | How | Result |
|---|---|---|---|---|
| po-1 | the day's holiday is the first in priority order, Valentine's first on Feb 14 | world.ts:223 | Lean `feb14_is_valentine`, `weekdays_right`; conform world | all cases: the real decor = the model on all 7 305 days of 2026–2045; in the model Feb 14 is always Valentine's |
| po-2 | the board's holiday (`themesOn`) is the wall's (`decorOn`) | theme.ts:71 | conform world | all cases: 7 305 days |
| po-3 | the board's Christmas steps are the days the decor changes | theme.ts:51-57 | conform world | all cases: 7 305 days (each step named on the board is the day the decor changes) |
| po-4 | Thanksgiving is Nov 22..28, inside Christmas stage 3 | world.ts:211 | Lean `thanksgiving_range`, `wreath_day_in_november`, `thanksgiving_is_stage_3` | proved (2026–2045) |
| po-5 | `easter` gives a real date in March or April | world.ts:129-134 | Lean `easter_is_a_date`, `easter_is_a_sunday`; conform world | proved; the real `easter` = the model, 20 years |
| po-6 | Tết ± 7 days never crosses a year nor meets New Year | world.ts:149 | Lean `tet_inside_the_year`, `tet_known` | proved (the table's 20 years) |
| po-7 | never 4 rainy days in a row | world.ts:53 | Lean `never_four_rainy_days`, `three_rainy_days_can_happen`; conform world | proved for any day; on the real code 3 in a row at most in 7 305 days |
| po-8 | about one rainy day in five | world.ts:53 | conform world (measured) | assumption, measured: 1 392 rainy days of 7 305, one in 5.2 |
| po-9 | rain only by day and when the holiday leaves the window free | scene.ts:122 | conform world (`rainyDay` = `rainyOn` every day); read scene.ts | all cases + read: `rainy = sky !== 'night' && !deco.window && rainyDay(now)` |
| po-10 | `skyAt` splits the 24 hours; lunch ⇔ 12; minute 0..59 | world.ts:63-68 | Lean `sky_splits_the_day`, `lunch_is_by_day`; conform world | proved; real = model on 24 hours |
| po-11 | the clock hands' indices are 0..7 | round11.ts:69 | Lean `hands_in_range`; conform world | proved; real = model on all 1 440 minutes |
| po-12 | `decorAt`'s cache holds for its whole minute | world.ts:196 | read | read: the cache key is the minute; the decor depends on the date and hour only; `setClock` starts it over |
| po-13 | nobody changes the year table `holidaysOf` returns | world.ts:144 | read | read: returned as `readonly`, no caller writes to it |
| po-14 | the theme cache depends on the date only | theme.ts:88 | read | read: the cache key is the day number; themes depend on the date only |
| po-15 | day numbers and their dates agree (local in, UTC out) | world.ts:119 | conform world | all cases: 7 305 days, both ways |
| po-16 | "in N days" only for N > 1 | theme.ts:110 | Lean `in_days_only_ahead`; conform world | proved; the board's words checked on 7 305 days |
| po-17 | a next holiday exists, at least 1 day ahead | theme.ts:119 | conform world | all cases: 7 305 days. Note: `nextTheme` is only meaningful when nothing is on (it then names a day 1 or more ahead); it is only asked then |
| po-18 | the board gets at most 4 lines of at most 14 letters | board.ts:77 | conform world | all cases: 7 305 days, at most 4 lines of at most 14 letters |
| po-19 | at most two themes a day, at most one Christmas | theme.ts:72 | Lean `at_most_two_themes`; conform world | proved; real = model on 7 305 days |
| po-20 | every pixel write is checked or inside the 64 × 62 frame | round11.ts:39… | read; conform draw | read: `FB.s` checks every write; `sunPatch` writes straight but inside by its constants. 24 000 real frames drew with no write outside |
| po-21 | `fb.clip` is empty between top-level draws | fb.ts:37 | conform draw | all cases: 24 000 frames of 8 seeded days |
| po-22 | every painted color is 24-bit; -1 means not drawn | cells.ts:108 | conform draw | all cases: 24 000 frames, every pixel 24-bit or "not drawn" |
| po-23 | the person cache key covers every input of the drawing | people.ts:103 | conform draw (caches off = caches on) | all cases: 24 000 frames identical with the person cache off |
| po-24 | `ARMS`, `FACES`, `HATS` list every value | people.ts:115 | conform draw (caches off = caches on) | all cases for the arms, faces and hats those days use; a value missing from a table would draw differently with the cache off |
| po-25 | look ids stay under a million | people.ts:118 | read | read: ids count up from 0, one per look (about 20) |
| po-26 | every frame period in `person()` divides 48 | people.ts | conform draw (caches off = caches on) | all cases: 24 000 frames identical with the person cache off (a period not dividing 48 would differ) |
| po-27 | sprite points stay inside the scratch grid | people.ts:47 | read | read: `gput` drops any point outside the scratch grid |
| po-28 | palette letters are all defined; sprite rows are equally wide | people.ts:449 | conform draw (po-22) | all cases for the sprites those days draw: an undefined letter would paint a non-color (po-22 finds none) |
| po-29 | each `still()` key names every argument of its drawing | fb.ts:36 | conform draw (caches off = caches on) | all cases: 24 000 frames identical with `still`'s cache off |
| po-30 | `onCall` is set before the Courier's desk is drawn | scene.ts:247 | read | read: set in the same pass, before the desk's draw is queued |
| po-31 | feet rows are whole, never equal to a `DEPTH` half | scene.ts:535 | read | read: feet rows are rounded whole numbers; every `DEPTH` ends in .4, .5 or .6 |
| po-32 | no letter shows through a bubble or a person | scene.ts:547 | conform draw | all cases: 3 470 860 letters in 24 000 frames, none under a bubble or a person |
| po-33 | a bubble stays inside the frame | bubbles.ts:94 | conform draw | all cases: 24 000 frames |
| po-34 | a glow color is used by nothing else in its place (dark office) | scene.ts:563 | conform draw; test | **broken → fixed**: two blue ornaments on the tree glowed in the dark office (their blue is a light's blue). Fix: a tree pixel glows only where a light is (`treeLit`). Test: the dark-office test in `scene.test.ts`. After: nothing else is bright in 2 949 dark frames. The napping cat's white "z" stays bright in the window: left as is |
| po-35 | the dark runs after `settle`; the cat's eyes after the dark | scene.ts:558 | read | read: `lightsOff` runs after `settle()`, `catEyes` after it |
| po-36 | the to-do words use rows 2..6, the holiday words 2..5 | board.ts:47 | read; conform world (po-18) | read: rows come from the board's own rectangle; the holiday words leave the last row free |
| po-37 | gifts 0..4, tree 0..3 | holidays.ts:291 | conform world | all cases: 7 305 days |
| po-38 | the bottle's level is 0..4 | office.ts:275 | Lean `bottle_range`, `bottle_steps`, `bottle_monotone`; conform world | proved; real = model on 0..100 % |
| po-39 | the camera's top is even and inside the office | camera.ts:79 | Lean `goal_top_inside` | proved |
| po-40 | the glide reaches a fixed goal, never past it, in ≤ 63 steps | camera.ts:88 | Lean `glide_never_past`, `glide_closer`, `glide_arrives`, `left_arrives_in_63` | proved |
| po-41 | the camera's left edge stays inside the office | camera.ts:79 | Lean `old_left_can_hang_out`, `left_inside_after_step`; test | **broken → fixed**: a pane made wider left the camera's window past the office's right edge until the glide caught up. Fix: `Camera.step` first brings the window inside. Test in `camera.test.ts` |
| po-42 | `shapeFor` gives one shape or none for every size | pane.tsx:43 | conform world | all cases: every pane size up to 300 × 120 |
| po-43 | a shape is never bigger than the pane | pane.tsx:43 | conform world | all cases: every pane size up to 300 × 120 |
| po-44 | a bigger pane never gets a smaller camera | pane.tsx:43 | conform world | by design: 67 × 18 shows a 64-wide camera with the list under it, 68 × 18 a 32-wide camera with the list beside it (the list goes beside as soon as it fits) |
| po-45 | each drawn frame is one on from the last | loop.ts:116 | TLA+ `Frames` (`Frames.normal`, `Frames.eco`, `Frames.dark` hold; `Frames.dark.broken`); test `loop.test.ts` | **broken → fixed**: the dark office is drawn every 8th tick but the frame counter added as by day, so each frame jumped 4: the gold frame's twinkle, the tree's star, half the cat's "z" and New Year's tinsel stood still. Fix: in the dark a tick adds a quarter on even ticks only (`frameStep`, beside `drawEvery`). All states of the three paces; the test runs the real two functions on 96 ticks of each pace |
| po-46 | an unchanged frame gives the same cells object | cells.ts:126 | read | read: an unchanged frame returns the last object itself |
| po-47 | "inside" ⇒ every pixel read is in range | cells.ts:100 | Lean `window_reads_inside` | proved |
| po-48 | the cells' base64 is exact | cells.ts:138 | read | read only: no machine check of the base64 |
| po-49 | a text cell is one printable ASCII letter | fb.ts:84 | conform draw | all cases: 3 470 860 letters, each one printable ASCII |
| po-50 | the short office loses only an empty top row | pane.tsx:48 | conform world | **broken, left open** (your choice, Dec 6 2026): at 64+ columns × 28–31 rows the top text row is left off as "empty", but Lauren's nameplate (round 8) and the holiday wall are on it |
| po-51 | the list under the office keeps 2 rows | pane.tsx:48 | conform world | by design: at 64 × 28..32 the list under the short office gets 1 row (`rows - 1` in the code) |
| po-52 | one tick at a time | loop.ts:97 | – | assumption |
| po-53 | mounted ⇔ a picture pane is shown | loop.ts:97 | read | read: `onTick` returns unless `rt.mounted` |
| po-54 | a stored office has every field | loop.ts:85 | read | read: `{ ...EMPTY, ...stored }` on every load and change |
| po-55 | `lastActivity` 0 at start only for a new session | pane.tsx:66 | – | assumption |
| po-56 | stored times never go back | loop.ts:91 | – | assumption |
| po-57 | `askedBy` is the open dialog's owner | events.ts:153 | TLA+ `Dialogs` (`Dialogs.one` holds; `Dialogs.two.open`) | **broken, left open**: with two dialogs open at once the office remembers one asker, so "Your OK?" can go while one still waits. A fix needs a dialog id the events do not carry. One dialog at a time: all states |
| po-58 | `deniedCalls` holds only running calls | events.ts:116 | TLA+ `Dialogs`; test | **broken → fixed**: your "no" to an agent's call was never forgotten; a later call with that id showed "✗ you said no". Fix: forgotten when the call ends. Test in `events.test.ts` |
| po-59 | `asking` counts open questions, never below 0 | events.ts:102 | read | read: `Math.max(0, …)`, and the count goes up and down in one try/finally |
| po-60 | "Your OK?" ends when its call ends or is denied | events.ts:117 | TLA+ `Dialogs` (`Dialogs.broken`, `Dialogs`); test | **broken → fixed**: a "Your OK?" for one of the Manager's own tools (entering plan mode, a Sleep) stayed after the call ended. Fix: `afterCall` runs for those too. Test in `events.test.ts` |
| po-61 | a call's end is stored after its start | events.ts | read | read: the start is stored before the call runs, the end after it, each awaited |
| po-62 | an agent is on record before its events | office.ts:196 | – | assumption: the engine sends an agent's start before its other events |
| po-63 | every running agent's record ends | events.ts | – | assumption |
| po-64 | `turnActive` ⇔ between the main turn's start and end | office.ts | read | read: set only by `startTurn` and `endTurn`, called from the main turn's start and end |
| po-65 | `compacting` only while compacting | office.ts:114 | read | read: `endTurn` and the compaction's end both clear it |
| po-66 | jobs ≤ 40, recent ≤ 30, agents ≤ 60, `workMs` ≥ 0 | office.ts:126… | Lean `capped_list`; conform tables (po-O1, O2, O3, O6) | proved for the model; all cases on the real code: 120 000 random events |
| po-67 | a TodoWrite never clears the board by accident | events.ts:94 | read | read, not fixed: a TodoWrite with no `todos` list would clear the board; the engine checks the input first |
| po-68 | "On hold · error" outlives the turn's end | office.ts | read | read: `endTurn` keeps the words of a mood already "hold" |
| po-69 | `rt` values are real before use | pane.tsx:75 | – | assumption |
| po-70 | every `!` and cast is guarded | theme.ts:116… | read; conform world | read; and every real function ran on its whole closed set (7 305 days, 1 440 minutes, 300 × 120 sizes) with no exception |

## pixel-office: the simulation (94)

| Id | Rule | Relies on | How | Result |
|---|---|---|---|---|
| po-O1 | job ids are unique, at most 40 | office.ts:126 | conform tables | all cases: 120 000 random events on the real code |
| po-O2 | at most 30 finished jobs kept | office.ts:143 | conform tables | all cases: 120 000 random events |
| po-O3 | at most 60 agents; only finished ones are dropped | office.ts:177 | conform tables | by design: 60 at most always holds; a running agent is dropped only when no finished one is left to drop (over 60 running at once) |
| po-O4 | each agent's order number is unique and never reused | office.ts:187 | conform tables | all cases: 281 616 checks, no order number given twice |
| po-O5 | done or failed ⇒ has an end time; running ⇒ none | office.ts:347 | conform tables; read | all cases for the statuses the events set: a running agent has no end time |
| po-O6 | `workMs` ≥ 0 | office.ts:112 | conform tables; TLA+ `Party` (Counted) | all cases; all states |
| po-O7 | a party shows only while the mood is done; it counts as seen only if seen | office.ts:97, 397 | TLA+ `Party` (`Party` holds, `Party.open`); conform tables; fuzz | all states: a party shows only on "Done!", and one cut off by a new turn within 4 s is owed. **broken, left open**: a "Question?" notice between turns cuts the party short too, and then it is not owed (replayed, po-O7b). A fix needs a new stored field; it is rare |
| po-O8 | the party's 2 min rounds as the list's "Done in" does | office.ts:113 | conform tables | all cases: every turn length to 5 min in 7 ms steps: a party ⇔ the list says "Done in 2m 0s" or more |
| po-O9 | frozen ⇔ the mood is stopped | office.ts:284-295 | conform tables | all cases: 120 000 random offices |
| po-O10 | night ⇒ no turn on, and something happened before | office.ts:297 | conform tables | all cases: 120 000 random offices |
| po-O11 | mood plan ⇒ a turn is on and plan mode is on | office.ts:285 | conform tables | all cases: 240 000 checks |
| po-O12 | paced shows are in start order, each ends at or after its job | office.ts:160 | read | read only (the mod's own tests in `office.test.ts` cover the pace) |
| po-O13 | a finished job's "since" stays the same tick to tick | office.ts:325, 339 | replay; see po-L12 | by design: the "since" of a worker's last finish does change when the record changes (a new turn, the 31st finish, a briefing's call ending). The rule that counts is po-L12 |
| po-O14 | the `!` in `view()` are guarded | office.ts:313 | read | read: each `!` follows the check that makes it safe |
| po-O15 | `ascii(s, n)` is at most n long for n ≥ 2 | office.ts:73 | conform tables | all cases: 10 strings × n 2..40, ASCII only |
| po-O16 | every staff member is on exactly one list line | office.ts:437 | fuzz, 100 seeds | seeds: held on 100 seeded days (250 000 ticks). Not proved |
| po-O17 | the waiting count is ≥ 0 | office.ts:461 | read | read: the three groups are parts of one list; the line shows only for a count above 0 |
| po-O18 | at most 2 agents at desks (the desk names) | office.ts:454 | TLA+ `Desks` (OneEach) | all states (4 agents) |
| po-O19 | `fitRows`: at most its rows, the Manager first, no row too wide | office.ts:571 | conform sim; fuzz | seeds: 268 500 real lists fitted to 5 pane sizes, never over its rows. Not proved |
| po-O20 | `ROLES` holds every role once | office.ts:50 | conform tables | all cases |
| po-O21 | `NAME` and `JOB_WORD` have the same keys | office.ts:52 | conform tables | all cases (`NAME` against `WHO`) |
| po-O22 | the bottle's level is 0..4 (= po-38) | office.ts:275 | see po-38 | proved (po-38) |
| po-L1 | someone with an act exists, is not leaving, and is headed to the act's spot | life.ts:556 | conform sim | seeds: 150 hostile days (375 000 ticks). Not proved |
| po-L2 | chats, visits and hosting are two-sided | life.ts:520 | conform sim; fuzz | seeds: 150 hostile days + 100 fuzz days. Not proved |
| po-L3 | at most 2 people huddle | life.ts:347 | conform sim; fuzz | seeds. Not proved |
| po-L4 | a huddle only after 8 s of thinking, once a stretch | life.ts:338 | fuzz, 100 seeds | seeds. Not proved |
| po-L5 | a huddle lasts only while the Manager thinks at the chair | life.ts:505 | read | read: `valid()` ends a huddle when the Manager stops thinking or leaves the chair |
| po-L6 | one person per spot, and per pixel | life.ts:585 | TLA+ `Spots` (`Spots`, `Spots.noline` hold; `Spots.line.broken`); test; conform sim (by the pixel) | **broken → fixed**: the door and the line's third place are one pixel: the Courier handed a parcel over standing on an agent in line (5 agents and a `git push`). Fix (your pick): no parcel walk while an agent is at, or heading to, that place; one arriving turns the Courier back; the report as usual (`Life.shipping`). Test in `life.test.ts`; all states in the model; no two people headed for one pixel in 400 hostile days (1 000 000 ticks). One case stays: for the 4 s after Esc nobody moves, so the Courier turns back only when that ends |
| po-L7 | nobody crowds the report spots (`NEAR`) | life.ts:70, 814 | TLA+ `Spots` (`Spots.broken`, `Spots`); test; fuzz 100 seeds | **broken → fixed**: after a /clear in the middle of a turn the Manager stood by the Courier's (or Typist's) desk and a visitor walked to the same pixel (fuzz seed 62). Fix: `NEAR` names the look-over spot for the visit spot. Test in `life.test.ts` |
| po-L8 | the Planner and an agent share desk 2 for less than a tick | life.ts:295 | fuzz, 100 seeds (two on one spot) | seeds. Not proved |
| po-L9 | the two from home never come in | life.ts:236 | conform sim; fuzz | seeds: never inside in 150 + 100 days; read: `Life.sync` never brings them in |
| po-L10 | nobody heads to a break spot in work time | life.ts:508 | fuzz, 100 seeds | seeds. Not proved |
| po-L11 | nobody sets off for a break during a party | life.ts:303 | fuzz, 100 seeds; test | seeds. Not proved |
| po-L12 | a finished job is reported once, a failed one never | life.ts:544 | TLA+ `Reports` (`Reports.broken`, `Reports`); test; conform sim | **broken → fixed**: a worker reported twice: after her report, an older finish turned up as her last one (the turn failed after a briefing; or a new turn within 5 s of a reply). Fix: only a finish newer than the one reported is reported. Test in `life.test.ts`; all states in the model; 5 047 reports in 150 hostile days |
| po-L13 | a parcel run is reported | life.ts:748 | test; fuzz (parcel runs) | seeds: at 8 ticks a second the run takes 4 s of the 6 s window. Slower ticks could miss it: timing, not proved. (A parcel kept at the desk because of the line is reported as any job: test, po-L6) |
| po-L14 | at most 2 set off at once (soft) | life.ts:311 | read | read: a soft limit, 2 s at most |
| po-L15 | a hold ends with its act | life.ts:516 | read | read: `endAct` drops the hold |
| po-L16 | `think` is 0..3, `thought` ≥ 0 | life.ts:318 | read | read: `think` steps by 1 between 0 and 3; `thought` counts up or is 0 |
| po-L17 | only done lines are ticked on the board | life.ts:436 | fuzz, 100 seeds | seeds. Not proved |
| po-L18 | a lightbulb only after thinking | life.ts:470, 724 | test; conform sim | **broken → fixed**: a lightbulb over the Manager with no thinking before it: the first 4 ticks after every reload, and for a job starting at tick 15. Fix: the start values are "never" (`-Infinity`). Test in `life.test.ts`; none in 400 hostile days. The golden day's ticks 0–3 changed (the stray bulb, 200 pixels, nothing else: compared frame by frame with the code before) |
| po-L19 | no modulo by zero | life.ts:478… | read | read: every `%` is by a list that holds the asker, or is guarded |
| po-L20 | a pick is never from an empty list | life.ts:575… | read | read: 'own' is always left to pick; every other pick checks its list first |
| po-L21 | a paper plane needs 2 people at desks | life.ts:763 | read | read: `atDesk.length < 2` returns |
| po-L22 | the thinking poses loop ends | life.ts:685 | read | read: at most one pass over the poses |
| po-L23 | the Planner's desk is desk 1 in every table | life.ts:777… | conform tables | all cases |
| po-L24 | `SUP[..]!` and `VISIT[..]!` are guarded | life.ts:804 | conform tables; read | all cases: every look-over and home spot is a real spot; the uses are guarded |
| po-L25 | at night the Manager leaves last | life.ts:211 | fuzz, 100 seeds | seeds. Not proved |
| po-L26 | `managerHome` only while closing up | life.ts:249 | read | read: cleared whenever not closing |
| po-L27 | whoever is "arriving" is staff, and arrives | life.ts:361 | fuzz, 100 seeds (the opening) | seeds. Not proved |
| po-L28 | the laptop's tick count stays a 32-bit whole number | life.ts:391 | read | read: whole tick counts, far under 2³¹ |
| po-L29 | someone called back at night stays in view | life.ts:241 | test; conform sim | **broken → fixed**: someone in the picture, called back while waiting to walk out (the Janitor done early, the night ending), was hidden for up to 2 s, then showed again. Fix: only who has not come in yet is hidden (`Actor.outside`, `BigSim.unseen`). Test in `life.test.ts`; none in 400 hostile days. The golden day's ticks 2932–2936 changed (Lauren stays in view, 15 pixels, nothing else) |
| po-L30 | the Manager is free only when not leaving | life.ts:288 | read | read |
| po-L31 | one random stream drives every pick | life.ts | – | assumption |
| po-W1 | 0 ≤ t ≤ length; arrived ⇒ t = length, no delay | walk.ts:212 | conform sim | seeds: 3.8 million checks in 150 hostile days; nobody walks over 400 ticks. Not proved |
| po-W2 | every speed is above 0 | walk.ts | conform sim | seeds. Not proved |
| po-W3 | leaving ⇒ headed to the door, gone on arrival | walk.ts:334 | conform sim | seeds; read: `leaving` is only ever set with the door as the goal |
| po-W4 | a route is never empty, ends at its spot, follows the hallways | walk.ts:35 | conform tables | all cases: 33 602 walks, from every pixel of the floor to every spot, on both maps: each starts there, ends at the spot and stays on the hallways |
| po-W5 | everyone stands on their hallway map | walk.ts:117 | conform sim | seeds: everyone on their own map's floor at every tick of 150 hostile days. Not proved |
| po-W6 | desks 1 and 3 never hold an agent | walk.ts:296 | conform sim; fuzz | seeds; read: only `AGENT_DESKS` (4 and 2) are ever given |
| po-W7 | no agent holds two desks | walk.ts:282 | TLA+ `Desks` (OneDesk); conform sim | all states (4 agents) |
| po-W8 | "leaving" agents are desk holders | walk.ts:353 | TLA+ `Desks` (LeavingHold); conform sim | all states (4 agents) |
| po-W9 | a taken desk has its agent inside | walk.ts:263, 300 | TLA+ `Desks` (NoGhost; `Desks.ghost.open`); conform sim; hunt | all states while an agent always gets a look. Model only: were a look refused to a desk holder who then ended, the desk would stay taken for good. Not reached on the real code: 550 hostile days and 400 days of agents starting and ending within a tick (8 inside at once on 130 ticks, never a holder without a look). Not proved that 8 looks always suffice |
| po-W10 | no two agents inside share a look | walk.ts:255 | conform sim; fuzz | seeds: no two agents inside share a look, 946 867 checks. Read: `giveLook` only gives a free one. Not proved |
| po-W11 | an agent headed to a desk holds it; one in line is not seated | walk.ts:311 | TLA+ `Desks` (OwnPlace); conform sim | all states (4 agents) |
| po-W12 | at most 3 in line | walk.ts:308 | TLA+ `Desks` (OneEach); conform sim | all states with 4 agents (2 in line); a line of 3: seeds only |
| po-W13 | no desk changes hands while frozen or cleaning | walk.ts:297 | TLA+ `Desks` (Fair) | all states (4 agents) |
| po-W14 | a desk goes to a running agent first | walk.ts:300 | TLA+ `Desks` (Fair) | all states (4 agents) |
| po-W15 | the line's count is ≥ 0 | walk.ts | read | read: a sum of two list lengths |
| po-W16 | while cleaning: only the Janitor, busy agents at desks, workers with a job | walk.ts:269 | fuzz, 100 seeds | seeds. Not proved |
| po-W17 | dark ⇒ nobody inside | walk.ts:360 | conform sim; read | read: `dark` is "night and no actor"; seeds agree |
| po-W18 | equal routes are picked by map order | walk.ts | – | assumption |
| po-W19 | the Janitor's stop index wraps at 10 | walk.ts:345 | read | read: `% SWEEP_SPOTS.length`, 10 stops (conform tables) |
| po-W20 | agent ids never equal a staff id | walk.ts:148 | read | read: an agent's actor id starts "sec:", no staff id does |
| po-W21 | `sync` then `step`, same view, once a tick | loop.ts:103 | read | read: `onTick` calls `sync` then `step` with one view, under `rt.ticking` |
| po-C1 | the cat always stands on a spot of its map | cat.ts:63 | conform tables (po-W4) | all cases: a walk from every floor pixel to each of the cat's stops stays on the hallways |
| po-C2 | by day the cat never picks the stop it is on | cat.ts:89 | read | read: `pick` leaves out the stop it is on; the same stop again only makes it stay |
| po-C3 | the cat's desk names match the desks | cat.ts:13 | conform tables | all cases |
| po-C4 | the cat hops only onto a free desk | cat.ts:73 | read | read: only a desk with nobody at it and nobody coming; it hops off when taken |
| po-C5 | the cat is never stuck walking | cat.ts | fuzz, 100 seeds | seeds. Not proved |
| po-C6 | the cat is not a person (dark, taken) | cat.ts | read | read: the cat is not among `sim.actors` |
| po-K1 | the shown mood is busy ⇔ the real one is | calm.ts:33 | conform tables | all cases: 200 000 random mood steps with random gaps |
| po-K2 | the calm window keeps only the last 1.5 s | calm.ts:30 | read | read: older looks are dropped at each step |
| po-K3 | a mood is shown after every step | calm.ts:27 | conform tables (po-K1) | all cases: every one of 200 000 steps returned a mood |
| po-M1 | stream ⊂ work, meeting ⊂ work, urgent ∩ work = {permission, ask}, idle in none | moods.ts | conform tables | all cases: the 10 moods |
| po-M2 | "Question?" / "Your OK?" always end | office.ts | TLA+ `Dialogs`; conform tables | by design: a "Question?" between turns stays until the next turn starts (nothing else follows it). In a turn: see po-57, po-60 |
| po-B1 | the tool sets of `whoFor` do not overlap | labels.ts:9 | conform tables | all cases: 39 tools in 7 sets, none in two |
| po-B2 | a job's worker is never the Manager | labels.ts | conform tables | all cases: only the Manager's own 4 tools go to the Manager |
| po-B3 | `fit(s, n)` is at most n long for n ≥ 1 | labels.ts:42 | conform tables | all cases: 10 strings × n 1..40 |
| po-B4 | `fmtDuration` rounds as the party does (= po-O8) | labels.ts:194 | see po-O8 | all cases (po-O8) |
| po-Y1 | every spot is on a hallway its walkers may use | layout.ts | conform tables | all cases: 58 spots, both maps |
| po-Y2 | each tail is one straight piece, off the hallways | layout.ts | conform tables | all cases |
| po-Y3 | no two spots share a pixel | layout.ts | conform tables | by design: 4 pairs of spots share a pixel (door = wait2, visitCourier = supCourier, visitTypist = supTypist, sweep7 = patrol0). Who may stand there is what counts: po-L6, po-L7 (both fixed) |
| po-Y4 | the four desk tables are 4 long; agent desks are among them | layout.ts, world.ts | conform tables | all cases |
| po-Y5 | the order of `SPOTS` decides equal routes | layout.ts | – | assumption |
