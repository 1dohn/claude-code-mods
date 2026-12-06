---- MODULE Tag ----
\* producer-tag, one window: the finish timer and the plays (hooks/register.ts).
\* A play is not one step: it reads the clock, checks the cooldown, may wait for the store,
\* and only then records itself. Other plays, timers and the clock move in between.
\*   Mutex = FALSE  the code before the fix: plays interleave          (pt-P2 breaks)
\*   Mutex = TRUE   the fix: `play` runs one at a time (`lastPlay` chain)
EXTENDS Integers, FiniteSets
CONSTANTS Mutex, MaxT, Cooldown, MinWork, Calls, Timers
VARIABLES clock,       \* the time
          lastPlayed,  \* `lastPlayedAt`
          pc, at, why, \* each play call: where it is, the `now` it read, what it is for
          plays,       \* every sound played: [c, t]
          pending,     \* `pendingFinish` (0 = none)
          armed,       \* timers the engine still holds
          stopAt, nextTimer,
          workStart,   \* `workStartedAt`
          settled      \* ghost: nothing started since load or since a finish settled
vars == <<clock, lastPlayed, pc, at, why, plays, pending, armed, stopAt, nextTimer, workStart, settled>>

Never == -1000
Within(now, t, ms) == t # Never /\ now - t >= 0 /\ now - t < ms

Init == /\ clock = 0 /\ lastPlayed = Never
        /\ pc = [c \in Calls |-> "free"] /\ at = [c \in Calls |-> 0] /\ why = [c \in Calls |-> "ask"]
        /\ plays = {} /\ pending = 0 /\ armed = {} /\ stopAt = [k \in Timers |-> 0] /\ nextTimer = 1
        /\ workStart = Never /\ settled = TRUE

Busy == {c \in Calls : pc[c] \in {"read", "mid"}}
Queue(c, w) == pc[c] = "free" /\ pc' = [pc EXCEPT ![c] = "queued"] /\ why' = [why EXCEPT ![c] = w]

Tick == clock < MaxT /\ clock' = clock + 1
        /\ UNCHANGED <<lastPlayed, pc, at, why, plays, pending, armed, stopAt, nextTimer, workStart, settled>>

\* A dialog's reminder: play('ask').
Notify == \E c \in Calls : Queue(c, "ask")
          /\ UNCHANGED <<clock, lastPlayed, at, plays, pending, armed, stopAt, nextTimer, workStart, settled>>

\* `const now = await $.clock.now()`
Begin(c) == /\ pc[c] = "queued" /\ (Mutex => Busy = {})
            /\ pc' = [pc EXCEPT ![c] = "read"] /\ at' = [at EXCEPT ![c] = clock]
            /\ UNCHANGED <<clock, lastPlayed, why, plays, pending, armed, stopAt, nextTimer, workStart, settled>>

Record(c) == /\ lastPlayed' = at[c] /\ plays' = plays \cup {[c |-> c, t |-> at[c]]}
             /\ pc' = [pc EXCEPT ![c] = "end"]

\* The cooldown check. A 'done' records at once; an 'ask' first waits for the store.
Check(c) == /\ pc[c] = "read"
            /\ IF Within(at[c], lastPlayed, Cooldown)
                 THEN pc' = [pc EXCEPT ![c] = "end"] /\ UNCHANGED <<lastPlayed, plays>>
                 ELSE IF why[c] = "done" THEN Record(c)
                      ELSE pc' = [pc EXCEPT ![c] = "mid"] /\ UNCHANGED <<lastPlayed, plays>>
            /\ UNCHANGED <<clock, at, why, pending, armed, stopAt, nextTimer, workStart, settled>>

Mid(c) == pc[c] = "mid" /\ Record(c)
          /\ UNCHANGED <<clock, at, why, pending, armed, stopAt, nextTimer, workStart, settled>>

\* finish(): Stop with nothing waited on, or StopFailure.
Stop == /\ nextTimer \in Timers
        /\ armed' = (armed \ {pending}) \cup {nextTimer} /\ pending' = nextTimer
        /\ stopAt' = [stopAt EXCEPT ![nextTimer] = clock] /\ nextTimer' = nextTimer + 1
        /\ UNCHANGED <<clock, lastPlayed, pc, at, why, plays, workStart, settled>>

\* The timer's callback, any time after the stop.
Fire(k) == /\ k \in armed /\ armed' = armed \ {k}
           /\ IF pending # k
                THEN UNCHANGED <<pc, why, pending, workStart, settled>>
                ELSE /\ pending' = 0 /\ workStart' = Never /\ settled' = TRUE
                     /\ IF workStart # Never /\ Within(stopAt[k], workStart, MinWork)
                          THEN UNCHANGED <<pc, why>>
                          ELSE \E c \in Calls : Queue(c, "done")
           /\ UNCHANGED <<clock, lastPlayed, at, plays, stopAt, nextTimer>>

\* A new main turn.
TurnStart == /\ armed' = armed \ {pending} /\ pending' = 0
             /\ workStart' = (IF workStart = Never THEN clock ELSE workStart) /\ settled' = FALSE
             /\ UNCHANGED <<clock, lastPlayed, pc, at, why, plays, stopAt, nextTimer>>

\* Your message.
Prompt == /\ workStart' = clock /\ settled' = FALSE
          /\ UNCHANGED <<clock, lastPlayed, pc, at, why, plays, pending, armed, stopAt, nextTimer>>

Next == Tick \/ Notify \/ Stop \/ TurnStart \/ Prompt
        \/ (\E c \in Calls : Begin(c) \/ Check(c) \/ Mid(c)) \/ (\E k \in Timers : Fire(k))

\* pt-P2: two sounds from one window are a cooldown apart.
Apart == \A p, q \in plays : p # q => (p.t - q.t >= Cooldown \/ q.t - p.t >= Cooldown)
\* pt-P1, pt-P5: the engine holds no timer but the pending one, so a cancelled finish cannot play.
OneTimer == armed \subseteq {pending}
\* pt-P4: the work's start is unknown only at load or after a finish settled.
StartKnown == workStart = Never => settled
====
