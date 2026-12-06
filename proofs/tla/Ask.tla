---- MODULE Ask ----
\* usage-forecast: `askServer` from two sessions (or two paths of one). Each reads the shared answer and its
\* own `serverAt`, then marks, then fetches: nothing makes the check and the mark one step (uf-A13).
EXTENDS Integers
CONSTANTS MaxT, Every
VARIABLES clock, shared, serverAt, pc, fetches
vars == <<clock, shared, serverAt, pc, fetches>>
Askers == {1, 2}
Init == clock = Every /\ shared = -Every /\ serverAt = [a \in Askers |-> 0] /\ pc = [a \in Askers |-> "idle"] /\ fetches = {}
Tick == clock < MaxT /\ clock' = clock + 1 /\ UNCHANGED <<shared, serverAt, pc, fetches>>
\* The check: no fresh shared answer, and this asker's own last ask is a minute old.
Check(a) == /\ pc[a] = "idle" /\ ~(clock - shared < Every) /\ clock - serverAt[a] >= Every
            /\ pc' = [pc EXCEPT ![a] = "fetch"] /\ serverAt' = [serverAt EXCEPT ![a] = clock]
            /\ UNCHANGED <<clock, shared, fetches>>
Fetch(a) == /\ pc[a] = "fetch" /\ fetches' = fetches \cup {[a |-> a, t |-> clock]} /\ shared' = clock
            /\ pc' = [pc EXCEPT ![a] = "idle"] /\ UNCHANGED <<clock, serverAt>>
Next == Tick \/ \E a \in Askers : Check(a) \/ Fetch(a)
\* uf-A13: two asks are a minute apart.
OncePerMinute == \A f, g \in fetches : f # g => (f.t - g.t >= Every \/ g.t - f.t >= Every)
====
