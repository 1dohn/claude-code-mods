import Proofs
/-!
Prints the models' tables, for `conform/*.ts` to compare with the real code case by case:
  lake env lean --run Dump.lean > ../.cache/lean-dump.txt
One line per case: `<table> <inputs…> = <result>`.
-/
open UsageForecast in
def dumpEffort : IO Unit := do
  -- env: 0 nothing, 1 a word that is no level, 2..6 the levels; the rest: 0 none, 1..5 the levels.
  let opt (n : Nat) : Option Nat := if n = 0 then none else some (n - 1)
  let envOf (n : Nat) : Env := if n = 0 then .empty else if n = 1 then .other else .level (n - 2)
  for e in List.range 7 do
    for t in List.range 6 do
      for s in List.range 6 do
        for oc in List.range 6 do
          for c in List.range 6 do
            let r := match setEffort (envOf e) (opt t) (opt s) (opt oc) (opt c) with
              | none => "-"
              | some n => toString n
            IO.println s!"effort {e} {t} {s} {oc} {c} = {r}"

open World in
def dumpWorld : IO Unit := do
  let b (x : Bool) : String := if x then "1" else "0"
  for y in World.years do
    for m in List.range' 1 12 do
      for d in List.range' 1 (dim y m) do
        let n := decorOn y m d 12
        let e := decorOn y m d 20
        IO.println s!"decor {y} {m} {d} = {n.holiday}|{n.wall}|{n.desk}|{n.window}|{e.window}|{n.tree}|{n.gifts}|{b n.wreath}|{n.hats}|{b n.eggs}|{n.floor}|{b n.snowy}"
        let sy := (season y m d).getD 0
        let ths := (themesOn y m d).map fun th => s!"{th.holiday.name}:{th.«from»}:{th.to}:{dayOf sy th}:{th.next}"
        IO.println s!"themes {y} {m} {d} = {";".intercalate ths}"
    IO.println s!"year {y} = {(easter y).1}/{(easter y).2} {thanksgiving y}"
  for h in List.range 24 do
    IO.println s!"sky {h} = {sky h}"
    for m in List.range 60 do
      IO.println s!"hands {h} {m} = {hourHand h m} {minuteHand m}"
  for u in List.range 101 do
    IO.println s!"bottle {u} = {bottleLeft u}"

def main : IO Unit := do
  dumpEffort
  dumpWorld
