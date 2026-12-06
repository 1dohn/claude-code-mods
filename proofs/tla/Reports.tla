---- MODULE Reports ----
\* pixel-office: one worker's reports to the Manager (hooks/life.ts `reporting`, `Life.reported`).
\* `view()` names the worker's last finish (`since`). That record changes under the worker: a new turn empties it,
\* the 31st finish pushes the oldest out, a briefing's call ends, the Typist's reply ended earlier than her last
\* edit. So `since` may be any finish made so far, or none (0), at any tick.
\*   Fixed = FALSE  the code before the fix: a finish is reported unless it is the very one reported last
\*   Fixed = TRUE   a finish is reported only if newer than the one reported last
EXTENDS Integers, Sequences
CONSTANTS MaxT, Fixed
VARIABLES now, finishes, since, reported, told
vars == <<now, finishes, since, reported, told>>
Init == now = 0 /\ finishes = {} /\ since = 0 /\ reported = 0 /\ told = <<>>
\* A job (or the reply) finishes: it is the newest finish.
Finish == /\ now < MaxT
          /\ now' = now + 1
          /\ finishes' = finishes \cup {now + 1}
          /\ since' = now + 1
          /\ UNCHANGED <<reported, told>>
\* The record changes: any finish made so far shows as the last one, or none.
Shift == /\ \E f \in finishes \cup {0} : since' = f
         /\ UNCHANGED <<now, finishes, reported, told>>
Takes == IF Fixed THEN since > reported ELSE since # reported
Report == /\ since # 0 /\ Takes
          /\ Len(told) < MaxT + 2
          /\ reported' = since
          /\ told' = Append(told, since)
          /\ UNCHANGED <<now, finishes, since>>
Next == Finish \/ Shift \/ Report
\* po-L12, po-O13: each report is for a finish newer than every one reported before: a finish is reported at
\* most once, and never after a newer one.
OnceAndNewer == \A i \in 1..Len(told) : \A j \in 1..Len(told) : i < j => told[i] < told[j]
====
