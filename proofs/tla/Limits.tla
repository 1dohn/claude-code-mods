---- MODULE Limits ----
\* usage-forecast: two sessions, the engine's readings and the store they share
\* (readUsage, withReading, syncShared, saveLimits in hooks/register.tsx). One window of one limit.
\*   LateEngine      a reply's reading is the account's % when the reply BEGAN (as the engine really
\*                   does), not when it ended
\*   BumpWhenTaken   the fix for uf-A7: `withReading` moves `limitsAt` only when it took the reading
\*   KeepHigher      the fix for uf-A1: a reply's reading lower than the % held (same window) is not taken
EXTENDS Integers
CONSTANTS MaxT, MaxPct, LateEngine, BumpWhenTaken, KeepHigher
VARIABLES clock,
          truth,    \* the account's real %: it only grows
          held, at, \* each session: the % shown, and `limitsAt`
          readAt,   \* ghost: when the % shown was really read
          peak,     \* ghost: the highest % each session has shown
          req,      \* the reading a running reply carries: [pct, t], or None
          store,    \* `lastLimits`: [pct, at, readAt], or None
          pend,     \* a `saveLimits` between its read and its write
          newest    \* ghost: the newest `at` any session wrote
vars == <<clock, truth, held, at, readAt, peak, req, store, pend, newest>>
Sessions == {1, 2}
None == [pct |-> -1, at |-> -1, readAt |-> -1]
Max(a, b) == IF a > b THEN a ELSE b

Init == /\ clock = 0 /\ truth = 0
        /\ held = [s \in Sessions |-> 0] /\ at = [s \in Sessions |-> 0] /\ readAt = [s \in Sessions |-> 0]
        /\ peak = [s \in Sessions |-> 0] /\ req = [s \in Sessions |-> None]
        /\ store = None /\ pend = [s \in Sessions |-> None] /\ newest = -1

Tick == clock < MaxT /\ clock' = clock + 1 /\ UNCHANGED <<truth, held, at, readAt, peak, req, store, pend, newest>>
\* Somebody uses the account.
Use == \E d \in 1..2 : truth + d <= MaxPct /\ truth' = truth + d
       /\ UNCHANGED <<clock, held, at, readAt, peak, req, store, pend, newest>>

\* A reply begins: its headers carry the account's % now.
Begin(s) == req[s] = None /\ req' = [req EXCEPT ![s] = [pct |-> truth, at |-> clock, readAt |-> clock]]
            /\ UNCHANGED <<clock, truth, held, at, readAt, peak, store, pend, newest>>

Show(s, pct) == held' = [held EXCEPT ![s] = pct] /\ peak' = [peak EXCEPT ![s] = Max(peak[s], pct)]

\* A reply ends: `readUsage` with a fresh reading. A higher held figure stands (before the fix: only up to 1 above).
End(s) == /\ req[s] # None
          /\ LET eng == IF LateEngine THEN req[s].pct ELSE truth
                 seen == IF LateEngine THEN req[s].readAt ELSE clock
             IN IF held[s] > eng /\ (KeepHigher \/ held[s] - eng <= 1)
                  THEN Show(s, held[s]) /\ UNCHANGED readAt
                  ELSE Show(s, eng) /\ readAt' = [readAt EXCEPT ![s] = seen]
          /\ at' = [at EXCEPT ![s] = clock] /\ req' = [req EXCEPT ![s] = None]
          /\ UNCHANGED <<clock, truth, store, pend, newest>>

\* The minute timer: `syncShared` + `withReading` (the merge takes a higher figure only).
Sync(s) == /\ store # None /\ store.at > at[s]
           /\ IF store.pct > held[s]
                THEN Show(s, store.pct) /\ readAt' = [readAt EXCEPT ![s] = store.readAt]
                     /\ at' = [at EXCEPT ![s] = store.at]
                ELSE UNCHANGED <<held, peak, readAt>>
                     /\ at' = IF BumpWhenTaken THEN at ELSE [at EXCEPT ![s] = store.at]
           /\ UNCHANGED <<clock, truth, req, store, pend, newest>>

\* `saveLimits`: a get, then a set. Other sessions run in between.
SaveRead(s) == /\ pend[s] = None
               /\ ~(store # None /\ (store.at > at[s] \/ (store.at = at[s] /\ store.pct = held[s])))
               /\ pend' = [pend EXCEPT ![s] = [pct |-> held[s], at |-> at[s], readAt |-> readAt[s]]]
               /\ UNCHANGED <<clock, truth, held, at, readAt, peak, req, store, newest>>
SaveWrite(s) == /\ pend[s] # None /\ store' = pend[s] /\ pend' = [pend EXCEPT ![s] = None]
                /\ newest' = Max(newest, pend[s].at)
                /\ UNCHANGED <<clock, truth, held, at, readAt, peak, req>>

Next == Tick \/ Use \/ \E s \in Sessions : Begin(s) \/ End(s) \/ Sync(s) \/ SaveRead(s) \/ SaveWrite(s)

\* uf-A1: in one window, the % a session shows never goes down.
NeverDown == \A s \in Sessions : held[s] >= peak[s]
\* A % shown is never more than the account really used.
NotAboveTruth == \A s \in Sessions : held[s] <= truth
\* uf-A7: `limitsAt` is when the % shown was read.
Honest == \A s \in Sessions : at[s] = readAt[s]
\* uf-A8: checked as a step rule in the .cfg: `limitsAt` never goes back.
AtNeverBack == [][\A s \in Sessions : at'[s] >= at[s]]_vars
\* uf-A9: with no write under way, the store holds the newest reading written.
StoreNewest == (\A s \in Sessions : pend[s] = None) => (store = None \/ store.at = newest)
====
