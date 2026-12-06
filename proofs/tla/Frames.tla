---- MODULE Frames ----
\* pixel-office: the picture's frame counter (hooks/loop.ts `onTick`: `rt.quarters`, `drawNow`), with nobody
\* walking, at one steady pace. The frame drawn is quarters \div 4.
\*   normal  a tick adds 2 quarters, a frame is drawn every 2nd tick
\*   eco     a tick adds 1,          a frame every 4th tick
\*   dark    a tick adds 1 on even ticks, a frame every 8th tick   (DarkFix = FALSE, before the fix: a tick added 2)
EXTENDS Integers
CONSTANTS Pace, MaxTick, DarkFix
VARIABLES tick, quarters, last, jump
vars == <<tick, quarters, last, jump>>
Add == IF Pace = "eco" THEN 1
       ELSE IF Pace = "dark" /\ DarkFix THEN (IF (tick + 1) % 2 = 0 THEN 1 ELSE 0)
       ELSE 2
Every == IF Pace = "normal" THEN 2 ELSE IF Pace = "eco" THEN 4 ELSE 8
Init == tick = 0 /\ quarters = 0 /\ last = -1 /\ jump = 1
Next == /\ tick < MaxTick
        /\ tick' = tick + 1
        /\ quarters' = quarters + Add
        /\ IF (tick + 1) % Every = 0
             THEN /\ last' = quarters' \div 4
                  /\ jump' = IF last < 0 THEN 1 ELSE (quarters' \div 4) - last
             ELSE UNCHANGED <<last, jump>>
\* po-45: each frame drawn is one on from the last (so whatever takes turns frame by frame keeps moving).
OneOn == jump = 1
====
