---- MODULE Spots ----
\* pixel-office: who may head for which spot (hooks/life.ts `next`, `reporting`, `manager`, `shipping`, `taken`,
\* `crowded`, `NEAR`; hooks/walk.ts `sync` for the line). Two pairs of spots are one pixel:
\*   visitC = supC   where a visitor stands at the Courier's desk = where the Manager looks over the Courier
\*   door   = wait2  where the Courier hands a parcel over        = the third place in the agents' line
\* (The Typist's side, visitT = supT with rep1, is the same shape.) Every pick is any choice; walking takes no
\* time here: a spot is "taken" from the moment someone heads for it, as in the code.
\*   NearFixed  NEAR[visitC] also names supC (the fix), not only rep0
\*   Line       agents may stand in line up to the door
\*   ShipGuard  the Courier walks no parcel to the door while an agent stands there (the fix for po-L6: `Life.shipping`)
EXTENDS Integers, FiniteSets
CONSTANTS NearFixed, Line, ShipGuard
Staff == {"courier", "typist", "planner"}
People == Staff \cup {"manager"}
VARIABLES dest, work, agent, reporting
vars == <<dest, work, agent, reporting>>
\* dest: where each one is or is headed. work: a turn is on. agent: an agent stands at wait2.
\* reporting: who walks to, or stands at, a report spot (a report goes on after the turn ends).
Home(p) == IF p = "manager" THEN "chair" ELSE p
Init == dest = [p \in People |-> Home(p)] /\ work = FALSE /\ agent = FALSE /\ reporting = {}
Taken(s, me) == \E p \in People \ {me} : dest[p] = s
Near(s) == IF s = "rep0" THEN {"visitC", "supC"}
           ELSE IF s = "visitC" THEN (IF NearFixed THEN {"rep0", "supC"} ELSE {"rep0"})
           ELSE {}
Crowded(s, me) == Taken(s, me) \/ \E n \in Near(s) : Taken(n, me)
Go(p, s) == dest' = [dest EXCEPT ![p] = s]

\* A turn starts: every break is over, each goes to their own place at once (a report goes on).
StartTurn == /\ ~work /\ work' = TRUE
             /\ dest' = [p \in People |-> IF p \in reporting THEN dest[p] ELSE Home(p)]
             /\ UNCHANGED <<agent, reporting>>
\* A turn ends (Done!, On hold): the Manager is needed at the desk.
EndTurn == /\ work /\ work' = FALSE /\ Go("manager", "chair") /\ UNCHANGED <<agent, reporting>>
\* /clear in the middle of a turn: the office is fresh, the Manager free, wherever they were headed.
Clear == /\ work /\ work' = FALSE /\ UNCHANGED <<dest, agent, reporting>>
\* While Claude works: the Manager looks over the Courier's shoulder (a slow job), unless someone comes to report.
LookOver == /\ work /\ dest["manager"] = "chair" /\ ~Taken("rep0", "manager")
            /\ Go("manager", "supC") /\ UNCHANGED <<work, agent, reporting>>
BackToDesk == /\ work /\ Go("manager", "chair") /\ UNCHANGED <<work, agent, reporting>>
\* A finished worker reports at the Manager's desk, when the Manager is there and the spot is not crowded.
Report(p) == /\ p \in Staff /\ p \notin reporting
             /\ dest["manager"] = "chair" /\ ~Crowded("rep0", p)
             /\ Go(p, "rep0") /\ reporting' = reporting \cup {p} /\ UNCHANGED <<work, agent>>
Reported(p) == /\ p \in reporting /\ reporting' = reporting \ {p}
               /\ Go(p, Home(p)) /\ UNCHANGED <<work, agent>>
\* Between turns: a break somewhere free, a visit to the Courier (not crowded), or back to one's own place.
Break(p) == /\ ~work /\ p \notin reporting
            /\ \/ (~Taken("coffee", p) /\ Go(p, "coffee"))
               \/ (p # "courier" /\ dest["courier"] = "courier" /\ ~Crowded("visitC", p) /\ Go(p, "visitC"))
               \/ Go(p, Home(p))
            /\ UNCHANGED <<work, agent, reporting>>
\* The Courier walks a parcel to the door after a git push, and back.
Ship == /\ "courier" \notin reporting /\ (ShipGuard => ~agent)
        /\ Go("courier", "door") /\ UNCHANGED <<work, agent, reporting>>
ShipBack == /\ dest["courier"] = "door" /\ Go("courier", "courier") /\ UNCHANGED <<work, agent, reporting>>
\* The agents' line grows to the door, or shrinks. (ShipGuard: the Courier on a parcel walk turns back.)
LineUp == /\ Line /\ ~agent /\ agent' = TRUE
          /\ IF ShipGuard /\ dest["courier"] = "door" THEN Go("courier", "courier") ELSE UNCHANGED dest
          /\ UNCHANGED <<work, reporting>>
LineOff == agent /\ agent' = FALSE /\ UNCHANGED <<dest, work, reporting>>
Next == StartTurn \/ EndTurn \/ Clear \/ LookOver \/ BackToDesk \/ Ship \/ ShipBack \/ LineUp \/ LineOff
        \/ \E p \in People : Report(p) \/ Reported(p) \/ Break(p)

Pixel(s) == IF s = "supC" THEN "visitC" ELSE IF s = "wait2" THEN "door" ELSE s
\* po-L6: never two people headed for one pixel (the agent in line counts).
OnePixel == /\ \A p, q \in People : p # q => Pixel(dest[p]) # Pixel(dest[q])
            /\ ~(agent /\ \E p \in People : Pixel(dest[p]) = "door")
\* po-L7: nobody stands right below a reporter (the visit / look-over spot under the report spot).
NotCrowded == \A p, q \in People : p # q /\ dest[p] = "rep0" => dest[q] \notin {"visitC", "supC"}
====
