---- MODULE Party ----
\* pixel-office: when a party is owed (hooks/office.ts `startTurn`, `endTurn`, `realMood`).
\* Work is counted in minutes: a done turn of 2 min or more parties, and so does 5 min added up since the last
\* party seen. A party shows while the mood is "done". Cut off within 4 s it is owed: the next done turn has it.
\*   Notices = FALSE  only a new turn follows a done turn
\*   Notices = TRUE   a "Question?" (an MCP server or a teammate asking) may come between turns
EXTENDS Integers
CONSTANTS Notices, MaxWork
VARIABLES on, mood, late, work, party, owed
vars == <<on, mood, late, work, party, owed>>
\* late: 4 s or more have passed since the mood was set. owed: a party was cut off before anyone saw it.
Init == on = FALSE /\ mood = "idle" /\ late = TRUE /\ work = 0 /\ party = FALSE /\ owed = FALSE
Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b
Start == /\ ~on
         /\ LET seen == mood # "done" \/ late
            IN  work' = IF ~party THEN work ELSE IF seen THEN 0 ELSE Max(work, 5)
         \* What really happened: the party showed 4 s only if the mood was still "done" and 4 s had passed.
         /\ owed' = (party /\ ~(mood = "done" /\ late))
         /\ on' = TRUE /\ mood' = "think" /\ late' = FALSE /\ party' = FALSE
\* A turn ends "done" after 0..3 minutes.
Done == /\ on
        /\ \E len \in 0..3 :
             /\ work' = Min(work + len, MaxWork)
             /\ party' = (len >= 2 \/ work + len >= 5)
        /\ on' = FALSE /\ mood' = "done" /\ late' = FALSE /\ owed' = FALSE
\* A turn ends stopped or failed: its time counts, no party.
Fail == /\ on
        /\ \E len \in 0..3 : work' = Min(work + len, MaxWork)
        /\ on' = FALSE /\ mood' = "hold" /\ late' = FALSE /\ party' = FALSE
        /\ UNCHANGED owed
Wait == ~late /\ late' = TRUE /\ UNCHANGED <<on, mood, work, party, owed>>
Notice == Notices /\ ~on /\ mood' = "ask" /\ late' = FALSE /\ UNCHANGED <<on, work, party, owed>>
Next == Start \/ Done \/ Fail \/ Wait \/ Notice
\* po-O7: a party nobody saw is owed: the count stands at 5 min, so the next done turn parties.
Owed == owed => work >= 5
\* po-O6: the count never goes below 0.
Counted == work >= 0
====
