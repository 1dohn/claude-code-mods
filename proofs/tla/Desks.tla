---- MODULE Desks ----
\* pixel-office: the agents' desks and the line at the door (hooks/walk.ts `BigSim.sync`, `remove`, `giveLook`).
\* One `Sync` is the code's sync(), step by step; between two of them anything may happen to the record (agents
\* start, wait, wake, end), the Janitor, Esc and the Planner's job. Walking takes any time (`Out`, `SetOff`).
\*   LooksFail = FALSE  an agent always gets a look (8 looks, see RESULTS.md po-W9)
\*   LooksFail = TRUE   a look may be refused at any time (more than the code can do: every order of events of
\*                      the real office is also one of this model)
EXTENDS Integers, FiniteSets
CONSTANTS N, LooksFail
A == 1..N
D == {1, 3}              \* the two desks agents may take: desk 3 first, then the Planner's desk 1
Spot(i) == IF i = 1 THEN "d1" ELSE "d3"
Wait == {"w0", "w1", "w2"}
VARIABLES st, desks, lv, pos, fresh, jan, frozen, busy, dirty, bad, pc, w
vars == <<st, desks, lv, pos, fresh, jan, frozen, busy, dirty, bad, pc, w>>
env == <<st, jan, frozen, busy>>
\* st: on the record as running, waiting (a teammate, or cheering), or not at all. desks: who holds each desk (0:
\* nobody). lv: holders told to go (`this.leaving`). pos: out of the office, headed to a spot, or walking out ("exit").
\* fresh: not set off yet (`delay > 0`). busy: the Planner has a job. dirty: the record changed since the last sync.
\* bad: a sync handed a desk over against po-W13 or po-W14 (kept, so an invariant can see it).
\* pc, w: a sync in the making. It is one call in the code: nothing else happens while pc > 0, and the office
\* changes only at its last step.
None == [desks |-> [i \in D |-> 0], lv |-> {}, pos |-> [a \in A |-> "out"], fresh |-> {}, W |-> {}, line |-> {},
         want |-> FALSE, front |-> {}]
Init == /\ st = [a \in A |-> "none"] /\ desks = [i \in D |-> 0] /\ lv = {} /\ pos = [a \in A |-> "out"]
        /\ fresh = {} /\ jan = FALSE /\ frozen = FALSE /\ busy = FALSE /\ dirty = FALSE /\ bad = FALSE
        /\ pc = 0 /\ w = None

Remove(s, a) == [s EXCEPT !.desks = [i \in D |-> IF s.desks[i] = a THEN 0 ELSE s.desks[i]], !.lv = @ \ {a},
                          !.pos[a] = "out", !.fresh = @ \ {a}]
Send(s, a) == IF s.pos[a] \in {"out", "exit"} THEN s
              ELSE IF a \in s.fresh THEN Remove(s, a)
              ELSE [s EXCEPT !.pos[a] = "exit"]
First(S) == CHOOSE x \in S : \A y \in S : x <= y
\* The line's order: running ones first, then by spawn order.
Head(S) == IF \E x \in S : st[x] = "run" THEN First({x \in S : st[x] = "run"}) ELSE First(S)
Step(n, next) == pc = n /\ pc' = n + 1 /\ w' = next /\ UNCHANGED <<env, desks, lv, pos, fresh, dirty, bad>>

Begin == /\ pc = 0
         /\ w' = [desks |-> desks, lv |-> lv, pos |-> pos, fresh |-> fresh, line |-> {}, want |-> FALSE, front |-> {},
                  W |-> IF jan THEN {a \in A : st[a] = "run" /\ \E i \in D : desks[i] = a} ELSE {a \in A : st[a] # "none"}]
         /\ pc' = 1 /\ UNCHANGED <<env, desks, lv, pos, fresh, dirty, bad>>
\* A holder no longer wanted walks out (desk 1, then desk 3).
Unwanted(i) == IF w.desks[i] # 0 /\ w.desks[i] \notin w.W
               THEN Send([w EXCEPT !.lv = @ \cup {w.desks[i]}], w.desks[i]) ELSE w
Lined == LET l == w.W \ {w.desks[i] : i \in D} IN [w EXCEPT !.line = l, !.want = \E x \in l : st[x] = "run"]
\* A waiting teammate gives its desk to a working agent in line.
GiveUp(i) == IF w.desks[i] # 0 /\ w.desks[i] \in w.W /\ st[w.desks[i]] # "run" /\ w.desks[i] \notin w.lv /\ w.want
             THEN Send([w EXCEPT !.lv = @ \cup {w.desks[i]}], w.desks[i]) ELSE w
\* Free desks go to the line's first: desk 3, then desk 1 unless the Planner has a job. Not after Esc, not while
\* the Janitor cleans.
Assign(i) == IF w.line # {} /\ ~frozen /\ ~jan /\ w.desks[i] = 0 /\ ~(i = 1 /\ busy)
             THEN [w EXCEPT !.desks[i] = Head(w.line), !.line = @ \ {Head(w.line)}] ELSE w
\* Walks agent `a` to `dest`: needs a look (`ok`); from outside (or turned back) maybe after a wait (`late`).
Place(a, dest, ok, late) ==
  \* (Whoever was in the office when the sync began has a look already.)
  IF w.pos[a] = dest \/ (~ok /\ pos[a] = "out") THEN w
  ELSE [w EXCEPT !.pos[a] = dest,
                 !.fresh = IF w.pos[a] \in {"out", "exit"} /\ late THEN @ \cup {a} ELSE @ \ {a}]
Looks == IF LooksFail THEN BOOLEAN ELSE {TRUE}
Seat(n, i) == \E ok \in Looks : \E late \in BOOLEAN :
  Step(n, IF w.desks[i] # 0 /\ w.desks[i] \in w.W /\ w.desks[i] \notin w.lv
          THEN Place(w.desks[i], IF i = 1 THEN "d1" ELSE "d3", ok, late) ELSE w)
\* The first three in line stand at the door.
Front(n, spot) == \E ok \in Looks : \E late \in BOOLEAN :
  Step(n, IF jan \/ w.line = {} THEN w
          ELSE LET a == Head(w.line) IN [Place(a, spot, ok, late) EXCEPT !.line = @ \ {a}, !.front = @ \cup {a}])
\* Anyone else at the door walks out; the sync is done.
End == /\ pc = 13
       /\ LET away == {a \in A : w.pos[a] \in Wait /\ a \notin w.front}
              e == [desks |-> [i \in D |-> IF w.desks[i] \in away /\ w.desks[i] \in w.fresh THEN 0 ELSE w.desks[i]],
                    lv |-> w.lv \ (away \cap w.fresh),
                    pos |-> [a \in A |-> IF a \in away THEN (IF a \in w.fresh THEN "out" ELSE "exit") ELSE w.pos[a]],
                    fresh |-> w.fresh \ away]
              \* po-W13: after Esc and while the Janitor cleans, no desk goes to anyone.
              handover == (frozen \/ jan) /\ \E i \in D : e.desks[i] \notin {desks[i], 0}
              \* po-W14: a desk never goes to a waiting agent while a running one is left without a desk.
              unfair == \E i \in D : /\ e.desks[i] # desks[i] /\ e.desks[i] # 0 /\ st[e.desks[i]] # "run"
                                      /\ \E x \in A : st[x] = "run" /\ x \notin {e.desks[k] : k \in D}
          IN /\ desks' = e.desks /\ lv' = e.lv /\ pos' = e.pos /\ fresh' = e.fresh
             /\ bad' = (bad \/ handover \/ unfair)
       /\ pc' = 0 /\ w' = None /\ dirty' = FALSE /\ UNCHANGED env
Sync == \/ Begin \/ End
        \/ Step(1, Unwanted(1)) \/ Step(2, Unwanted(3)) \/ Step(3, Lined)
        \/ Step(4, GiveUp(1)) \/ Step(5, GiveUp(3)) \/ Step(6, Assign(3)) \/ Step(7, Assign(1))
        \/ Seat(8, 3) \/ Seat(9, 1) \/ Front(10, "w0") \/ Front(11, "w1") \/ Front(12, "w2")

\* The record and the office change between two syncs.
Record(a) == /\ pc = 0 /\ \E to \in {"none", "run", "wait"} : to # st[a] /\ st' = [st EXCEPT ![a] = to]
             /\ dirty' = TRUE /\ UNCHANGED <<desks, lv, pos, fresh, jan, frozen, busy, bad, pc, w>>
Flip == /\ pc = 0
        /\ \/ (jan' = ~jan /\ UNCHANGED <<frozen, busy>>)
           \/ (frozen' = ~frozen /\ UNCHANGED <<jan, busy>>)
           \/ (busy' = ~busy /\ UNCHANGED <<jan, frozen>>)
        /\ dirty' = TRUE /\ UNCHANGED <<st, desks, lv, pos, fresh, bad, pc, w>>
\* Walking (not after Esc): someone sets off; someone walking out reaches the door.
SetOff(a) == /\ pc = 0 /\ ~frozen /\ a \in fresh /\ fresh' = fresh \ {a}
             /\ UNCHANGED <<env, desks, lv, pos, dirty, bad, pc, w>>
Out(a) == /\ pc = 0 /\ ~frozen /\ pos[a] = "exit"
          /\ desks' = [i \in D |-> IF desks[i] = a THEN 0 ELSE desks[i]] /\ lv' = lv \ {a}
          /\ pos' = [pos EXCEPT ![a] = "out"] /\ fresh' = fresh \ {a}
          /\ UNCHANGED <<env, dirty, bad, pc, w>>
Next == Sync \/ Flip \/ \E a \in A : Record(a) \/ SetOff(a) \/ Out(a)

Holders == {desks[i] : i \in D} \ {0}
\* po-W7: no agent holds two desks.
OneDesk == desks[1] # 0 => desks[1] # desks[3]
\* po-W8: only desk holders are told to go.
LeavingHold == lv \subseteq Holders
\* po-W11: headed to a desk, an agent holds it; in line, it holds none.
OwnPlace == \A a \in A : /\ \A i \in D : pos[a] = Spot(i) => desks[i] = a
                         /\ pos[a] \in Wait => a \notin Holders
\* po-W12, po-O18: one agent per desk and per place in line: at most 2 seated, 3 in line.
OneEach == \A a, b \in A : a # b /\ pos[a] = pos[b] => pos[a] \in {"out", "exit"}
\* po-W13, po-W14: no sync handed a desk over after Esc, while the Janitor cleans, or past a running agent.
Fair == ~bad
\* po-W9: after a sync, whoever holds a desk is in the office or still on the record.
NoGhost == ~dirty => \A i \in D : desks[i] # 0 /\ pos[desks[i]] = "out" => st[desks[i]] # "none"
====
