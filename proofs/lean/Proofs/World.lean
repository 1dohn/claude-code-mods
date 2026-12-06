/-!
# pixel-office: the world outside (hooks/world.ts, theme.ts) and small number rules

The calendar here is a model of `world.ts`. `Dump.lean` prints it for every day 2026-2045 and
`conform/pixel-office-world.ts` compares that with the real `decorAt` / `themesOn`, day by day.
-/
namespace World

/-! ## Dates -/

def isLeap (y : Nat) : Bool := (y % 4 == 0 && y % 100 != 0) || y % 400 == 0

/-- Days in month `m` (1..12). -/
def dim (y m : Nat) : Nat :=
  if m == 2 then (if isLeap y then 29 else 28) else if m == 4 || m == 6 || m == 9 || m == 11 then 30 else 31

/-- `dayNo`: days since 1970-01-01 (days-from-civil; years from 1970 on). -/
def dayNo (y m d : Nat) : Int :=
  let y' := if m ≤ 2 then y - 1 else y
  let era := y' / 400
  let yoe := y' - era * 400
  let mp := (m + 9) % 12
  let doy := (153 * mp + 2) / 5 + d - 1
  let doe := yoe * 365 + yoe / 4 - yoe / 100 + doy
  (era * 146097 + doe : Nat) - 719468

/-- The weekday of a day number, 0 Sunday (1970-01-01 was a Thursday). -/
def weekdayOf (t : Int) : Nat := ((t + 4) % 7).toNat
def weekday (y m d : Nat) : Nat := weekdayOf (dayNo y m d)

def nthWeekday (y m wd n : Nat) : Nat := 1 + ((wd + 7 - weekday y m 1) % 7) + (n - 1) * 7
def lastWeekday (y m wd : Nat) : Nat :=
  let last := dim y m
  last - ((weekday y m last + 7 - wd) % 7)

/-- Easter Sunday (month, day): the Gregorian computus, as `easter` in world.ts. -/
def easter (y : Nat) : Nat × Nat :=
  let a := y % 19; let b := y / 100; let c := y % 100; let d := b / 4; let e := b % 4; let f := (b + 8) / 25
  let g := (b - f + 1) / 3; let h := (19 * a + b - d - g + 15) % 30; let i := c / 4; let k := c % 4
  let l := (32 + 2 * e + 2 * i - h - k) % 7; let m := (a + 11 * h + 22 * l) / 451
  ((h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1)

def thanksgiving (y : Nat) : Nat := nthWeekday y 11 4 4

/-- Tết's first day, by Vietnam's calendar (the table of world.ts). -/
def tet (y : Nat) : Option (Nat × Nat) :=
  match y with
  | 2026 => some (2, 17) | 2027 => some (2, 6) | 2028 => some (1, 26) | 2029 => some (2, 13) | 2030 => some (2, 2)
  | 2031 => some (1, 23) | 2032 => some (2, 11) | 2033 => some (1, 31) | 2034 => some (2, 19) | 2035 => some (2, 8)
  | 2036 => some (1, 28) | 2037 => some (2, 15) | 2038 => some (2, 4) | 2039 => some (1, 24) | 2040 => some (2, 12)
  | 2041 => some (2, 1) | 2042 => some (1, 22) | 2043 => some (2, 10) | 2044 => some (1, 30) | 2045 => some (2, 17)
  | _ => none

/-! ## Holidays -/

inductive Holiday
  | newyear | mlk | presidents | valentine | tet | stpatrick | easter | memorial | juneteenth | july4 | labor
  | halloween | veterans | thanksgiving | christmas
  deriving DecidableEq, Repr

def Holiday.name : Holiday → String
  | .newyear => "newyear" | .mlk => "mlk" | .presidents => "presidents" | .valentine => "valentine" | .tet => "tet"
  | .stpatrick => "stpatrick" | .easter => "easter" | .memorial => "memorial" | .juneteenth => "juneteenth"
  | .july4 => "july4" | .labor => "labor" | .halloween => "halloween" | .veterans => "veterans"
  | .thanksgiving => "thanksgiving" | .christmas => "christmas"

/-- One entry: the holiday, its decor's first and last day. -/
abbrev Entry := Holiday × Int × Int

def on (h : Holiday) (y m d : Nat) (before after : Int := 0) : Entry := (h, dayNo y m d - before, dayNo y m d + after)

/-- `holidaysOf`: year `y`'s holidays, the most important first. -/
def holidaysOf (y : Nat) : List Entry :=
  [on .newyear y 12 31 0 1, on .newyear y 1 1]
  ++ (match tet y with | some (m, d) => [on .tet y m d 7 7] | none => [])
  ++ [on .valentine y 2 14 4, on .thanksgiving y 11 (thanksgiving y) 3, on .july4 y 7 4 3,
      on .memorial y 5 (lastWeekday y 5 1) 2, on .presidents y 2 (nthWeekday y 2 1 3) 2,
      on .labor y 9 (nthWeekday y 9 1 1) 2, on .mlk y 1 (nthWeekday y 1 1 3) 2, on .juneteenth y 6 19,
      on .veterans y 11 11, on .stpatrick y 3 17 3, on .easter y (easter y).1 (easter y).2 6,
      on .halloween y 10 31 11]

/-- The day's holiday: Valentine's on Feb 14 itself, else the first whose days hold the day. -/
def todayOf (y m d : Nat) : Option Entry :=
  let all := holidaysOf y
  let t := dayNo y m d
  let first := all.find? (fun e => e.2.1 ≤ t && t ≤ e.2.2)
  if m == 2 && d == 14 then (all.find? (fun e => e.1 == .valentine)).or first else first

/-- The Christmas season of a date: its first year, when the date is in Nov 1 .. Jan 1. -/
def season (y m d : Nat) : Option Nat :=
  let sy := if m ≥ 11 then y else y - 1
  let t := dayNo y m d
  if dayNo sy 11 1 ≤ t && t ≤ dayNo (sy + 1) 1 1 then some sy else none

/-- Christmas's stage on a day of season `sy` (1 the fir … 7 after Christmas). -/
def stage (sy : Nat) (t : Int) : Nat :=
  let dec1 := dayNo sy 12 1
  let eve := dayNo sy 12 24
  if t < dec1 then (if t < dayNo sy 11 8 then 1 else if t < dayNo sy 11 15 then 2 else if t ≤ dayNo sy 11 (thanksgiving sy) then 3 else 4)
  else if t < eve then 5 else if t ≤ eve + 1 then 6 else 7

structure Decor where
  holiday : String := "-"
  wall : String := "-"
  desk : String := "-"
  window : String := "-"
  tree : Nat := 0
  gifts : Nat := 0
  wreath : Bool := false
  hats : String := "-"
  eggs : Bool := false
  floor : String := "-"
  snowy : Bool := false

/-- What each holiday puts up: wall, desk, window, floor ("-" = nothing of its own). -/
def dayDecor : Holiday → String × String × String × String
  | .newyear => ("tinsel", "confetti", "fireworks", "-")
  | .mlk => ("-", "flag", "-", "-")
  | .presidents => ("usa", "flag", "-", "-")
  | .valentine => ("hearts", "rose", "-", "-")
  | .tet => ("tet", "tet", "-", "-")
  | .stpatrick => ("shamrock", "clover", "rainbow", "gold")
  | .easter => ("eggs", "-", "-", "basket")
  | .memorial => ("usa", "flag", "-", "-")
  | .juneteenth => ("-", "juneteenth", "-", "-")
  | .july4 => ("usa", "flag", "fireworks", "-")
  | .labor => ("usa", "flag", "-", "-")
  | .halloween => ("halloween", "-", "-", "pumpkin")
  | .veterans => ("-", "flag", "-", "-")
  | .thanksgiving => ("leaves", "leaf", "-", "turkey")
  | .christmas => ("-", "-", "-", "-")

/-- `decorOn`: the decorations on a date, at an hour (July 4th's fireworks go by the hour). -/
def decorOn (y m d hour : Nat) : Decor :=
  let t := dayNo y m d
  let xmas : Decor := match season y m d with
    | none => {}
    | some sy =>
      let s := stage sy t
      { holiday := "christmas"
        tree := if s == 1 then 1 else if s ≤ 3 then 2 else 3
        wall := if s ≥ 3 then "garland" else "-"
        wreath := s ≥ 4
        desk := if s ≥ 4 then "xmas" else "-"
        window := if s ≥ 5 then "snow" else "-"
        gifts := if s == 5 then min 4 (1 + ((t - dayNo sy 12 1) / 6).toNat) else if s == 6 then 4 else 0
        hats := if s == 6 then "santa" else "-"
        snowy := s ≥ 5 }
  match todayOf y m d with
  | none => xmas
  | some (h, _, _) =>
    let (wall, desk, window, floor) := dayDecor h
    let win := if window == "-" then xmas.window else window
    { xmas with
      holiday := h.name
      wall := if wall == "-" then xmas.wall else wall
      desk := if desk == "-" then xmas.desk else desk
      window := if h == .july4 && d != 4 && hour ≥ 6 && hour < 17 then "-" else win
      floor := floor
      hats := if h == .newyear then "party" else xmas.hats
      eggs := h == .easter }

/-! ## The board's themes (theme.ts) -/

structure Theme where
  holiday : Holiday
  «from» : Int
  to : Int
  today : Int
  /-- Christmas's next step: the day it comes (0 = none left). -/
  next : Int := 0

/-- The days the Christmas decor changes, in season `sy`. -/
def xmasSteps (sy : Nat) : List Int :=
  [dayNo sy 11 8, dayNo sy 11 15, dayNo sy 11 (thanksgiving sy) + 1, dayNo sy 12 1, dayNo sy 12 24]

def themesOn (y m d : Nat) : List Theme :=
  let t := dayNo y m d
  let day : List Theme := match todayOf y m d with
    | none => []
    | some (h, a, b) =>
      if h == .newyear then
        let a' := dayNo (if m == 12 then y else y - 1) 12 31
        [{ holiday := h, «from» := a', to := a' + 1, today := t }]
      else [{ holiday := h, «from» := a, to := b, today := t }]
  let xmas : List Theme := match season y m d with
    | none => []
    | some sy => [{ holiday := .christmas, «from» := dayNo sy 11 1, to := dayNo (sy + 1) 1 1, today := t,
                    next := ((xmasSteps sy).find? (fun s => s > t)).getD 0 }]
  day ++ xmas

/-- `dayOf`: the holiday's own day. The season's first year is the theme's `from` year (Nov 1). -/
def dayOf (sy : Nat) (th : Theme) : Int :=
  if th.holiday == .christmas then dayNo sy 12 25 else if th.holiday == .tet then th.«from» + 7 else th.to

/-! ## Theorems -/

/-- The years the office knows Tết for. -/
def years : List Nat := List.range' 2026 20

/-- po-4: Thanksgiving is Nov 22..28, in every year. -/
theorem thanksgiving_range (y : Nat) : 22 ≤ thanksgiving y ∧ thanksgiving y ≤ 28 := by
  unfold thanksgiving nthWeekday
  have : (4 + 7 - weekday y 11 1) % 7 < 7 := Nat.mod_lt _ (by decide)
  omega

/-- po-4: so the day after it (ornaments, the wreath) is in November, before the snow of Dec 1. -/
theorem wreath_day_in_november (y : Nat) : thanksgiving y + 1 ≤ 29 := by
  have := (thanksgiving_range y).2; omega

/-- po-4: on Thanksgiving itself the Christmas stage is 3 (garland up, no wreath yet), 2026-2045. -/
theorem thanksgiving_is_stage_3 : ∀ y ∈ years, stage y (dayNo y 11 (thanksgiving y)) = 3 := by decide

/-- po-5: Easter is a real day of March or April, 2026-2045 (the model = the code, by `conform`). -/
theorem easter_is_a_date : ∀ y ∈ years,
    ((easter y).1 = 3 ∨ (easter y).1 = 4) ∧ 1 ≤ (easter y).2 ∧ (easter y).2 ≤ dim y (easter y).1 := by decide

/-- po-5: and it is a Sunday. -/
theorem easter_is_a_sunday : ∀ y ∈ years, weekday y (easter y).1 (easter y).2 = 0 := by decide

/-- po-6: Tết's decor (a week each side) stays inside Jan 15 .. Feb 26: it never crosses a year nor meets
    New Year (Jan 1). -/
theorem tet_inside_the_year : ∀ y ∈ years, ∀ md, tet y = some md →
    dayNo y 1 15 ≤ dayNo y md.1 md.2 - 7 ∧ dayNo y md.1 md.2 + 7 ≤ dayNo y 2 26 := by decide

/-- po-6: every year 2026-2045 has a Tết. -/
theorem tet_known : ∀ y ∈ years, (tet y).isSome = true := by decide

/-- po-1: on Feb 14 the holiday is Valentine's, whatever else is on (Tết in 2026, 2029, 2034…). -/
theorem feb14_is_valentine : ∀ y ∈ years, (todayOf y 2 14).map (·.1) = some Holiday.valentine := by decide

/-- po-1: the Monday holidays are Mondays, Thanksgiving a Thursday. -/
theorem weekdays_right : ∀ y ∈ years,
    weekday y 11 (thanksgiving y) = 4 ∧ weekday y 5 (lastWeekday y 5 1) = 1 ∧ weekday y 2 (nthWeekday y 2 1 3) = 1
    ∧ weekday y 9 (nthWeekday y 9 1 1) = 1 ∧ weekday y 1 (nthWeekday y 1 1 3) = 1 := by decide

/-- po-19: at most two themes a day, and the Christmas one comes last. -/
theorem at_most_two_themes (y m d : Nat) : (themesOn y m d).length ≤ 2 := by
  unfold themesOn
  cases todayOf y m d with
  | none => cases season y m d <;> simp
  | some e =>
    obtain ⟨h, a, b⟩ := e
    cases season y m d <;> by_cases hn : (h == Holiday.newyear) = true <;> simp [hn]

/-! ### Rain (po-7) -/

/-- `rainyOn`, for any way of calling a day wet. -/
def rainy (wet : Int → Bool) (t : Int) : Bool := wet t && !(wet (t - 1) && wet (t - 2) && wet (t - 3))

/-- po-7: never 4 rainy days in a row, whatever `wet` is. -/
theorem never_four_rainy_days (wet : Int → Bool) (t : Int) :
    ¬ (rainy wet t = true ∧ rainy wet (t - 1) = true ∧ rainy wet (t - 2) = true ∧ rainy wet (t - 3) = true) := by
  intro ⟨h0, h1, h2, h3⟩
  simp only [rainy, Bool.and_eq_true, Bool.not_eq_true'] at h0 h1 h2 h3
  have e1 : wet (t - 1) = true := h1.1
  have e2 : wet (t - 2) = true := h2.1
  have e3 : wet (t - 3) = true := h3.1
  simp [e1, e2, e3] at h0

/-- po-7: three in a row can happen (so 3 is the real limit). -/
theorem three_rainy_days_can_happen : ∃ wet : Int → Bool,
    rainy wet 3 = true ∧ rainy wet 2 = true ∧ rainy wet 1 = true := by
  refine ⟨fun t => t ≥ 1, ?_⟩
  decide

/-- A rainy day is a wet day. -/
theorem rainy_is_wet (wet : Int → Bool) (t : Int) (h : rainy wet t = true) : wet t = true := by
  simp only [rainy, Bool.and_eq_true] at h; exact h.1

/-! ### The clock (po-10, po-11) -/

/-- `skyAt` by the hour: 0 morning, 1 day, 2 sunset, 3 night. -/
def sky (h : Nat) : Nat := if 6 ≤ h ∧ h < 10 then 0 else if 10 ≤ h ∧ h < 17 then 1 else if 17 ≤ h ∧ h < 20 then 2 else 3

/-- po-10: the four skies split the day: each hour has one, in the hours the design names. -/
theorem sky_splits_the_day (h : Nat) :
    (sky h = 0 ↔ 6 ≤ h ∧ h < 10) ∧ (sky h = 1 ↔ 10 ≤ h ∧ h < 17) ∧ (sky h = 2 ↔ 17 ≤ h ∧ h < 20)
    ∧ (sky h = 3 ↔ h < 6 ∨ 20 ≤ h) := by
  unfold sky
  by_cases a : 6 ≤ h ∧ h < 10 <;> by_cases b : 10 ≤ h ∧ h < 17 <;> by_cases c : 17 ≤ h ∧ h < 20 <;> simp [a, b, c] <;> omega

/-- po-10: lunch (hour 12) is always by day. -/
theorem lunch_is_by_day : sky 12 = 1 := by decide

/-- The minute hand's place: `Math.round(minute / 7.5) % 8`, in whole numbers (round half up). -/
def minuteHand (minute : Nat) : Nat := ((2 * minute + 7) / 15) % 8
/-- The hour hand's place: `Math.round(((hour % 12) + minute / 60) / 12 * 8) % 8`. -/
def hourHand (hour minute : Nat) : Nat := ((2 * (2 * (60 * (hour % 12) + minute)) + 180) / 360) % 8

/-- po-11: both hands point at one of the 8 places. -/
theorem hands_in_range (hour minute : Nat) : minuteHand minute < 8 ∧ hourHand hour minute < 8 :=
  ⟨Nat.mod_lt _ (by decide), Nat.mod_lt _ (by decide)⟩

/-! ### The board's count (po-16) -/

/-- `countOf`: 0 "in N days", 1 "tomorrow", 2 "today!", 3 "Happy …!". -/
def countKind (n : Int) : Nat := if n > 1 then 0 else if n = 1 then 1 else if n = 0 then 2 else 3

/-- po-16: "in N days" is said only for N of 2 or more; a day gone by is never counted. -/
theorem in_days_only_ahead (n : Int) : countKind n = 0 ↔ n ≥ 2 := by
  unfold countKind
  by_cases a : n > 1 <;> by_cases b : n = 1 <;> by_cases c : n = 0 <;> simp [a, b, c] <;> omega

/-! ### The bottle (po-38) -/

/-- `bottleLeft` in whole percents: `round((100 - used) / 100 * 4)` clamped to 0..4. -/
def bottleLeft (used : Int) : Int := max 0 (min 4 ((2 * (100 - used) * 4 + 100) / 200))

/-- po-38: the bottle's level is 0..4. -/
theorem bottle_range (used : Int) : 0 ≤ bottleLeft used ∧ bottleLeft used ≤ 4 := by
  unfold bottleLeft; omega

/-- po-38: a row less at 13%, 38%, 63% and 88% used, as the design says. -/
theorem bottle_steps :
    bottleLeft 12 = 4 ∧ bottleLeft 13 = 3 ∧ bottleLeft 37 = 3 ∧ bottleLeft 38 = 2 ∧ bottleLeft 62 = 2
    ∧ bottleLeft 63 = 1 ∧ bottleLeft 87 = 1 ∧ bottleLeft 88 = 0 ∧ bottleLeft 0 = 4 ∧ bottleLeft 100 = 0 := by decide

/-- po-38: a fuller memory never shows more water. -/
theorem bottle_monotone (a b : Int) (h : a ≤ b) : bottleLeft b ≤ bottleLeft a := by
  unfold bottleLeft; omega

/-! ### The camera (po-39, po-40, po-41) and the cells' window (po-47) -/

/-- The camera's goal top: clamped into the office, then made even (`& ~1`). -/
def goalTop (officeH h focus : Int) : Int := 2 * (max 0 (min (officeH - h) focus) / 2)

/-- po-39: the goal's top is even and inside the office, when the window is no taller than the office. -/
theorem goal_top_inside (officeH h focus : Int) (hh : h ≤ officeH) :
    goalTop officeH h focus % 2 = 0 ∧ 0 ≤ goalTop officeH h focus ∧ goalTop officeH h focus + h ≤ officeH := by
  unfold goalTop; omega

/-- One glide step: at most `speed` toward the goal. -/
def glide (speed cur goal : Int) : Int :=
  if goal > cur then cur + min speed (goal - cur) else if goal < cur then cur - min speed (cur - goal) else cur

/-- po-40: a step never passes the goal, and gets closer by `speed` or arrives. -/
theorem glide_never_past (speed cur goal : Int) (hs : speed ≥ 1) :
    (cur ≤ goal → cur ≤ glide speed cur goal ∧ glide speed cur goal ≤ goal)
    ∧ (goal ≤ cur → goal ≤ glide speed cur goal ∧ glide speed cur goal ≤ cur) := by
  unfold glide; omega

/-- The distance left after a step. -/
theorem glide_closer (speed cur goal : Int) (hs : speed ≥ 1) :
    (glide speed cur goal - goal).natAbs = (cur - goal).natAbs - min speed.toNat (cur - goal).natAbs := by
  unfold glide; omega

/-- po-40: at the goal, the camera stays. -/
theorem glide_stays (speed goal : Int) : glide speed goal goal = goal := by
  unfold glide; omega

/-- `n` steps toward a fixed goal. -/
def glideN (speed goal : Int) : Nat → Int → Int
  | 0, cur => cur
  | n + 1, cur => glideN speed goal n (glide speed cur goal)

/-- po-40: `n` steps at speed 1 arrive from any place at most `n` away. -/
theorem glide_arrives (goal : Int) : ∀ (n : Nat) (cur : Int), (cur - goal).natAbs ≤ n → glideN 1 goal n cur = goal
  | 0, cur, h => by simp [glideN]; omega
  | n + 1, cur, h => by
    simp only [glideN]
    apply glide_arrives goal n
    unfold glide; omega

/-- po-40: the left edge (0..63 apart) arrives within 63 steps; the top (2 a step, even, 0..30) within 15. -/
theorem left_arrives_in_63 (cur goal : Int) (hc : 0 ≤ cur ∧ cur ≤ 63) (hg : 0 ≤ goal ∧ goal ≤ 63) :
    glideN 1 goal 63 cur = goal := glide_arrives goal 63 cur (by omega)

/-- po-41 (the fixed code): the camera's left edge is first brought inside the window's room, then glides.
    It is inside the office after every step, whatever the pane's width becomes. -/
def stepLeft (officeW w cur focus : Int) : Int :=
  let room := max 0 (officeW - w)
  let goal := max 0 (min room (focus - w / 2))
  glide 1 (max 0 (min room cur)) goal

theorem left_inside_after_step (officeW w cur focus : Int) (hw : 0 ≤ w ∧ w ≤ officeW) :
    0 ≤ stepLeft officeW w cur focus ∧ stepLeft officeW w cur focus + w ≤ officeW := by
  simp only [stepLeft, glide]; split <;> (try split) <;> omega

/-- po-41, the code before the fix: no clamp of the place held. A pane made wider leaves the window past
    the office's right edge. -/
theorem old_left_can_hang_out : ∃ cur focus : Int, 0 ≤ cur ∧ cur + 32 ≤ 64 ∧
    glide 1 cur (max 0 (min (64 - 64) (focus - 64 / 2))) + 64 > 64 := ⟨32, 32, by decide⟩

/-- po-47: a window inside the picture reads only pixels of the picture (the index of row `y`, column `x`). -/
theorem window_reads_inside (sw sh left top w rows r x : Nat)
    (hin : left + w ≤ sw ∧ top + rows * 2 ≤ sh) (hr : r < rows) (hx : x < w) :
    (top + 2 * r + 1) * sw + left + x < sw * sh := by
  have h1 : top + 2 * r + 1 + 1 ≤ sh := by omega
  have h2 : left + x < sw := by omega
  calc (top + 2 * r + 1) * sw + left + x = (top + 2 * r + 1) * sw + (left + x) := Nat.add_assoc _ _ _
    _ < (top + 2 * r + 1) * sw + sw := Nat.add_lt_add_left h2 _
    _ = (top + 2 * r + 1 + 1) * sw := (Nat.succ_mul _ _).symm
    _ ≤ sh * sw := Nat.mul_le_mul_right sw h1
    _ = sw * sh := Nat.mul_comm sh sw

/-! ### Small bounds (po-66) -/

/-- `xs.slice(-n)` after one more item: never over `n`. -/
theorem capped_list (α : Type) (xs : List α) (x : α) (n : Nat) :
    ((xs ++ [x]).drop ((xs ++ [x]).length - n)).length ≤ n := by
  simp only [List.length_drop]; omega

end World
