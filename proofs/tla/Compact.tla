---- MODULE Compact ----
\* usage-forecast: where auto-compact runs (`readCompact` in register.tsx). The engine's setting (`truth`) moves by
\* this session's /autocompact or /config (the hook reads after it), or by another session or a hand edit (only a
\* later read sees it). A read is two steps: the engine's answer, then the write to the band (`held`). Readers: the
\* command hook, the minute timer, the turn's end (it stands for the model switch and the compaction too).
\*   Hooks = FALSE: the code before Dec 10 2026 (no command hook, no minute read).
\*   Serial = FALSE: reads run side by side; TRUE: one at a time, in call order (`compactRuns`).
EXTENDS Naturals
CONSTANTS Vals, Hooks, Serial
VARIABLES truth, held, pc, got, want, otherPending
vars == <<truth, held, pc, got, want, otherPending>>
Readers == {"cmd", "minute", "turn"}
Init == /\ truth \in Vals /\ held = truth /\ pc = [r \in Readers |-> "idle"] /\ got = [r \in Readers |-> truth]
        /\ want = [r \in Readers |-> FALSE] /\ otherPending = FALSE
Busy(r) == pc[r] # "idle"
\* This session's /autocompact or /config: the hook asks for a read after the setting is saved.
OwnChange == \E v \in Vals : v # truth /\ truth' = v /\ want' = (IF Hooks THEN [want EXCEPT !["cmd"] = TRUE] ELSE want)
             /\ UNCHANGED <<held, pc, got, otherPending>>
\* Another session, or a hand edit: nothing here hears of it.
OtherChange == \E v \in Vals : v # truth /\ truth' = v /\ otherPending' = TRUE /\ UNCHANGED <<held, pc, got, want>>
\* The minute timer (from the fix on) and a turn's end ask for a read whenever they like.
Ask(r) == /\ (r = "turn" \/ (r = "minute" /\ Hooks)) /\ ~want[r] /\ want' = [want EXCEPT ![r] = TRUE]
          /\ UNCHANGED <<truth, held, pc, got, otherPending>>
\* A read starts; one at a time when Serial (a later call waits for the one before).
Begin(r) == /\ want[r] /\ ~Busy(r) /\ (Serial => \A q \in Readers : ~Busy(q))
            /\ want' = [want EXCEPT ![r] = FALSE] /\ pc' = [pc EXCEPT ![r] = "read"]
            /\ UNCHANGED <<truth, held, got, otherPending>>
\* The engine answers with the setting as it is now: any change before this is seen.
Read(r) == /\ pc[r] = "read" /\ got' = [got EXCEPT ![r] = truth] /\ pc' = [pc EXCEPT ![r] = "write"] /\ otherPending' = FALSE
           /\ UNCHANGED <<truth, held, want>>
Write(r) == /\ pc[r] = "write" /\ held' = got[r] /\ pc' = [pc EXCEPT ![r] = "idle"] /\ UNCHANGED <<truth, got, want, otherPending>>
Next == OwnChange \/ OtherChange \/ \E r \in Readers : Ask(r) \/ Begin(r) \/ Read(r) \/ Write(r)
\* uf-I1: at rest (no read asked or running) and no other session's change unseen, the band holds the engine's setting.
AtRest == ((\A r \in Readers : ~Busy(r) /\ ~want[r]) /\ ~otherPending) => held = truth
====
