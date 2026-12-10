# Proofs of the mods' hidden rules

A hidden rule (an invariant) is something the code relies on but never states or checks, like "a shown % never
goes down in one window" or "one person per spot". This folder lists them all for the three mods and, for each,
proves it, searches for a case that breaks it, or shows the case that does.

No mod loads this folder.

## Run it

    sh proofs/run.sh

It ends with 0 only if everything holds, and prints one line per step. About 20 minutes.

Needs: node, `brew install openjdk elan-init` (Java for TLA+, Lean 4). The TLA+ jar is fetched into `.cache/`.

## What is here

| Path | What |
|---|---|
| `RESULTS.md` | one row per rule: where the code relies on it, how it was checked, the result |
| `lean/` | Lean 4 theorems on small models of pure functions (dates, the clock, merges, the camera, the bottle) |
| `tla/` | TLA+ models of things that move (sessions sharing a store, dialogs, desks, spots, reports, the party, frames), walked by TLC in every state |
| `conform/` | node scripts that run the REAL code: on every case of a closed set (every day of 2026–2045, every pane size, every spot pair), and on hostile seeded days with the rules checked every tick |
| `replays/` | a model's counterexample that did not replay on the real code, kept as the record |
| `run.sh` | runs all of it, and pixel-office's fuzz on 100 seeded days |

## How much a result says

A proof tool proves its model, not the TypeScript. So each row of `RESULTS.md` says what ties the model to the code:

- `conform`: the real function gave the model's answer on every case.
- `replay`: the model's counterexample was run on the real code and broke it too. Only then is it called a bug.
- `seeds`: the real office ran seeded days. A search, not a proof.
- `read`: read in the code. No machine checked it.

The result words are at the top of `RESULTS.md`.

## TLA+ config names

| Name | Means | TLC must |
|---|---|---|
| `X.cfg`, `X.name.cfg` | the code as it is | find no error |
| `X.name.broken.cfg` | the code before a fix | find the counterexample |
| `X.name.open.cfg` | a known case left open (the row says why) | find the counterexample |

The model file is the name before the first dot (`Limits.late.broken.cfg` runs `Limits.tla`).

## Adding a rule

1. Add a row to `RESULTS.md` with a new id.
2. Pick the weakest tool that settles it:
   - a pure function on a closed set → a check in `conform/` (`check(rule, ok, detail)` from `lib.ts`);
   - a pure function on any input → a Lean theorem, and a `conform/` check that the real function matches the model;
   - an order of events → a TLA+ model. Keep one action small: one big action with nested `LET` is very slow
     (`Desks.tla` is one function cut into `pc` steps).
3. A counterexample: replay it on the real code first. If it replays, write the test in the mod (it must fail),
   then the fix. Keep the "before" as a `.broken.cfg`.
4. A rule known to break and left open: `knownBroken(...)` in its `conform/` script (the script fails if the rule
   ever holds in every case, so the row cannot go stale), or an `.open.cfg`.

## Debugging

- `VERBOSE=1 node .cache/<script>.cjs` prints the number of cases per rule.
- `node .cache/pixel-office-sim.cjs 400 2500`: 400 hostile days of 2 500 ticks (the default is 150).
- `node .cache/usage-forecast-sim.cjs 3000`: 3 000 hostile sessions of usage-forecast's reducers (the default is 400).
- TLC's log of a model: `.cache/<config name>.tlc.log`.
