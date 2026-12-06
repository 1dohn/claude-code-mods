---- MODULE Dialogs ----
\* pixel-office: "Your OK?" (hooks/events.ts: classic.PermissionRequest / PermissionDenied, the end of a tool
\* call, `afterCall` in office.ts). The office keeps ONE asker (`rt.askedBy`), the last who asked.
\*   Askers          who may have a dialog: "M" the Manager, agents
\*   MaxOpen         how many dialogs may be open at once (the engine queues them)
\*   OwnToolsEnd     a call of one of the Manager's own tools (entering plan mode) also ends its dialog
\*                   (FALSE = the code before its fix)
EXTENDS Integers, FiniteSets
CONSTANTS Askers, MaxOpen, OwnToolsEnd
VARIABLES open,     \* askers whose dialog is open or whose approved call still runs
          own,      \* the Manager's open call is one of its own tools (no worker)
          mood,     \* "permission" or "other"
          askedBy
vars == <<open, own, mood, askedBy>>
Card(S) == Cardinality(S)
Init == open = {} /\ own = FALSE /\ mood = "other" /\ askedBy = "M"
RequestOwn == /\ "M" \notin open /\ Card(open) < MaxOpen
              /\ open' = open \cup {"M"} /\ askedBy' = "M" /\ mood' = "permission" /\ own' = TRUE
RequestJob == /\ "M" \notin open /\ Card(open) < MaxOpen
              /\ open' = open \cup {"M"} /\ askedBy' = "M" /\ mood' = "permission" /\ own' = FALSE
RequestAgent(a) == /\ a # "M" /\ a \notin open /\ Card(open) < MaxOpen
                   /\ open' = open \cup {a} /\ askedBy' = a /\ mood' = "permission" /\ UNCHANGED own
\* The call ends (approved and run, or refused): `afterCall`.
End(a) == /\ a \in open /\ open' = open \ {a} /\ UNCHANGED askedBy
          /\ own' = IF a = "M" THEN FALSE ELSE own
          /\ mood' = IF mood = "permission" /\ askedBy = a /\ (a # "M" \/ ~own \/ OwnToolsEnd) THEN "other" ELSE mood
\* The person says no: the mood goes at once; the call's end follows.
Deny(a) == /\ a \in open /\ open' = open \ {a} /\ mood' = "other" /\ UNCHANGED askedBy
           /\ own' = IF a = "M" THEN FALSE ELSE own
Next == RequestOwn \/ RequestJob \/ \E a \in Askers : RequestAgent(a) \/ End(a) \/ Deny(a)
\* po-60: with no dialog left, "Your OK?" is gone.
Ends == open = {} => mood # "permission"
\* po-57: "Your OK?" shows as long as a dialog is open. FALSE with two dialogs open at once: the one asked
\* last ends (or is refused) first and takes the mood with it, though the other still waits.
Shows == open # {} => mood = "permission"
====
