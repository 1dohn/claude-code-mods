---- MODULE TagStore ----
\* producer-tag, two windows and the store they share (pt-P9).
\* A play records its time locally, then writes it to the store: a get/set store with no
\* compare-and-set, so the two writes land in any order.
EXTENDS Integers
CONSTANTS MaxT
VARIABLES clock, store, toWrite, newest
vars == <<clock, store, toWrite, newest>>
Windows == {1, 2}
None == -1
Init == clock = 0 /\ store = None /\ toWrite = [w \in Windows |-> None] /\ newest = None
Tick == clock < MaxT /\ clock' = clock + 1 /\ UNCHANGED <<store, toWrite, newest>>
Play(w) == toWrite[w] = None /\ toWrite' = [toWrite EXCEPT ![w] = clock] /\ newest' = clock
           /\ UNCHANGED <<clock, store>>
Write(w) == toWrite[w] # None /\ store' = toWrite[w] /\ toWrite' = [toWrite EXCEPT ![w] = None]
            /\ UNCHANGED <<clock, newest>>
Next == Tick \/ \E w \in Windows : Play(w) \/ Write(w)
\* pt-P9: once every write has landed, the store holds the newest play.
Newest == (\A w \in Windows : toWrite[w] = None) => store = newest
====
