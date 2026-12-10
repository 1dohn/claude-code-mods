/-!
# usage-forecast: the pure rules (hooks/weather.ts, hooks/rows.ts)

Percents are whole tenths of a point (the engine sends one decimal; the account's answer is rounded to
one on reading). Reset times are whole minutes. Money is whole cents.
-/
namespace UsageForecast

/-! ## Merging limit readings (`sameWindow`, `takes`, `mergeLimits`) -/

/-- `SAME_RESET_MS`: 30 minutes. -/
def SLACK : Int := 30

/-- Two reset times of one window. -/
def near (a b : Int) : Prop := a - b ≤ SLACK ∧ b - a ≤ SLACK
instance (a b : Int) : Decidable (near a b) := by unfold near; infer_instance

/-- `sameWindow(a, b)`; `none` = no reset time. -/
def sameWindow : Option Int → Option Int → Bool
  | none, none => true
  | some a, some b => decide (near a b)
  | _, _ => false

structure Reading where
  pct : Nat
  reset : Option Int
  isReset : Bool := false
  deriving DecidableEq, Repr

/-- `isSameReading`: both name a reset time, the same one. -/
def isSame (a b : Reading) : Bool :=
  match a.reset, b.reset with
  | some x, some y => decide (near x y)
  | _, _ => false

/-- `takes(m, o, now)`: the reading `o` from elsewhere beats the held `m`. -/
def takes (m o : Reading) (now : Int) : Bool :=
  match o.reset, m.reset with
  | none, none => !o.isReset && decide (o.pct > m.pct)
  | none, some _ => false
  | some ro, none => decide (ro > now)
  | some ro, some rm => if near rm ro then decide (o.pct > m.pct) else decide (ro > rm)

/-- One limit of `mergeLimits`: the held one, or the other when it is taken. -/
def merge (m o : Reading) (now : Int) : Reading := if takes m o now then o else m

/-- `takes` between two readings that both name a reset time. -/
theorem takes_some (px py : Nat) (rx ry now : Int) (ix iy : Bool) :
    takes ⟨px, some rx, ix⟩ ⟨py, some ry, iy⟩ now = true
      ↔ ((near rx ry ∧ py > px) ∨ (¬ near rx ry ∧ ry > rx)) := by
  simp only [takes]
  by_cases h : near rx ry <;> simp [h]

/-- uf-A1 (the merge path): in one window, merging never lowers the %. -/
theorem merge_same_window_never_down (m o : Reading) (now : Int) (h : isSame m o = true) :
    (merge m o now).pct ≥ m.pct := by
  unfold isSame at h
  cases hm : m.reset with
  | none => simp [hm] at h
  | some rm =>
    cases ho : o.reset with
    | none => simp [hm, ho] at h
    | some ro =>
      simp [hm, ho] at h
      simp only [merge, takes, hm, ho, h, ite_true]
      by_cases hp : o.pct > m.pct
      · simp [hp]; omega
      · simp [hp]

/-- uf-A1, in full: when a merge lowers the %, the reading taken names a reset time that the held one
    does not have, or a later window. -/
theorem merge_down_only_for_a_later_window (m o : Reading) (now : Int)
    (h : (merge m o now).pct < m.pct) :
    ∃ ro, o.reset = some ro ∧ (m.reset = none ∨ ∃ rm, m.reset = some rm ∧ ¬ near rm ro ∧ ro > rm) := by
  by_cases ht : takes m o now = true
  · simp only [merge, ht, ite_true] at h
    cases hm : m.reset with
    | none =>
      cases ho : o.reset with
      | none => simp [takes, hm, ho] at ht; omega
      | some ro => exact ⟨ro, rfl, Or.inl rfl⟩
    | some rm =>
      cases ho : o.reset with
      | none => simp [takes, hm, ho] at ht
      | some ro =>
        refine ⟨ro, rfl, Or.inr ⟨rm, rfl, ?_⟩⟩
        simp only [takes, hm, ho] at ht
        by_cases hn : near rm ro
        · simp [hn] at ht; omega
        · simp [hn] at ht; exact ⟨hn, ht⟩
  · simp only [merge, ht] at h
    simp at h

/-- uf-A3: merging the same reading twice changes nothing. -/
theorem merge_idempotent (m o : Reading) (now : Int) :
    merge (merge m o now) o now = merge m o now := by
  unfold merge
  by_cases h : takes m o now = true
  · have : takes o o now = false := by
      unfold takes
      cases ho : o.reset <;> simp [near, SLACK]
    simp [h, this]
  · simp [h]

/-- uf-A3: nothing taken hands back the held reading itself. -/
theorem merge_keeps_own (m o : Reading) (now : Int) (h : takes m o now = false) : merge m o now = m := by
  simp [merge, h]

/-- uf-A4: a reading with no reset time never replaces one that has it. -/
theorem no_reset_never_replaces (m o : Reading) (now : Int) (rm : Int)
    (hm : m.reset = some rm) (ho : o.reset = none) : takes m o now = false := by
  simp [takes, hm, ho]

/-- uf-A4: a "window reset" reading (0 %, no reset time) is never taken over a held limit. -/
theorem reset_reading_never_taken (m o : Reading) (now : Int)
    (hr : o.isReset = true) (ho : o.reset = none) : takes m o now = false := by
  cases hm : m.reset <;> simp [takes, hm, ho, hr]

/-- uf-A2, the counterexample: 30 minutes of slack do not chain. Held 50 % resetting at 10:00, then
    40 % at 10:25 and 30 % at 10:50 in either order: 30 % or 40 %. -/
theorem merge_order_matters :
    let m : Reading := { pct := 500, reset := some 600 }
    let a : Reading := { pct := 400, reset := some 625 }
    let b : Reading := { pct := 300, reset := some 650 }
    (merge (merge m a 0) b 0).pct = 300 ∧ (merge (merge m b 0) a 0).pct = 400 := by decide

/-- Reset times as they really come: two readings of one window are within the slack, and "one window"
    is then the same for all three (it chains). -/
def chains (x y z : Int) : Prop :=
  (near x y → near y z → near x z) ∧ (near x z → near z y → near x y) ∧ (near y x → near x z → near y z)

/-- uf-A2: when the reset times chain, the order two readings arrive in does not change the % shown,
    nor the window it is of. -/
theorem merge_order_free (pm pa pb : Nat) (rm ra rb now : Int) (hc : chains rm ra rb) (im ia ib : Bool) :
    let x := merge (merge ⟨pm, some rm, im⟩ ⟨pa, some ra, ia⟩ now) ⟨pb, some rb, ib⟩ now
    let y := merge (merge ⟨pm, some rm, im⟩ ⟨pb, some rb, ib⟩ now) ⟨pa, some ra, ia⟩ now
    x.pct = y.pct ∧ ∃ rx ry, x.reset = some rx ∧ y.reset = some ry ∧ near rx ry := by
  simp only [merge]
  by_cases t1 : takes ⟨pm, some rm, im⟩ ⟨pa, some ra, ia⟩ now = true <;>
  by_cases t2 : takes ⟨pm, some rm, im⟩ ⟨pb, some rb, ib⟩ now = true <;>
  by_cases t3 : takes ⟨pa, some ra, ia⟩ ⟨pb, some rb, ib⟩ now = true <;>
  by_cases t4 : takes ⟨pb, some rb, ib⟩ ⟨pa, some ra, ia⟩ now = true <;>
  simp only [t1, t2, t3, t4, ite_true, ite_false, Bool.false_eq_true, ↓reduceIte] <;>
  simp only [takes_some, chains, near, SLACK] at t1 t2 t3 t4 hc <;>
  refine ⟨?_, _, _, rfl, rfl, ?_⟩ <;>
  first | trivial | omega | (simp only [near, SLACK]; omega)

/-- uf-A12 (`reviveLimits`): a window whose reset time has passed reads 0 % with no reset time. -/
def revive (l : Reading) (now : Int) : Reading :=
  match l.reset with
  | some r => if r ≤ now then { pct := 0, reset := none, isReset := true } else l
  | none => l

theorem revived_is_fresh (l : Reading) (now r : Int) (h : l.reset = some r) (hp : r ≤ now) :
    revive l now = { pct := 0, reset := none, isReset := true } := by
  simp [revive, h, hp]

theorem revive_keeps_live (l : Reading) (now : Int) (h : ∀ r, l.reset = some r → now < r) :
    revive l now = l := by
  unfold revive
  cases hr : l.reset with
  | none => rfl
  | some r => have := h r hr; simp; omega

/-- A revived reading is never taken over a held one (with uf-A4). -/
theorem revived_never_taken (m l : Reading) (now r : Int) (h : l.reset = some r) (hp : r ≤ now) :
    takes m (revive l now) now = false := by
  rw [revived_is_fresh l now r h hp]; exact reset_reading_never_taken m _ now rfl rfl

/-! ## A turn's share (`turnDelta`) -/

/-- `turnDelta` with a rate, in tenths: `share` is the rounded `spent × rate` (≥ 0). -/
def shareDelta (pct : Nat) (start : Option Nat) (share : Nat) : Nat :=
  let cap := match start with
    | none => pct
    | some s => min pct (pct - s + 10)
  min (max 1 share) cap

/-- uf-B11: this session's share never tops what the account moved plus one point, nor the window. -/
theorem share_capped (pct s share : Nat) (h : s ≤ pct) :
    shareDelta pct (some s) share ≤ pct - s + 10 ∧ shareDelta pct (some s) share ≤ pct := by
  simp [shareDelta]; omega

theorem share_capped_no_start (pct share : Nat) : shareDelta pct none share ≤ pct := by
  simp [shareDelta]; omega

/-- uf-A14: the slack is one whole point, whatever the reading's step: a move of 0.1 can show as 1.1. -/
theorem slack_is_a_point : shareDelta 105 (some 104) 50 = 11 := by decide

/-! ## The session totals' starts (`rebaseTotals`) -/

structure Start where
  spent : Nat
  fable : Nat
  pct : Option Nat := none
  reset : Option Int := none
  isReset : Bool := false
  deriving DecidableEq, Repr

/-- One pass of `rebaseTotals`' rule for one limit: the new start, or `none` when nothing changes. -/
def rule (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading) : Option Start :=
  match f with
  | none => some { spent, fable, pct := if fair then some l.pct else none, reset := l.reset }
  | some f =>
    if !l.isReset && !f.isReset && !sameWindow f.reset l.reset then some { spent, fable, reset := l.reset }
    else if l.isReset then (if f.isReset then none else some { spent, fable, isReset := true })
    else if f.isReset then some { spent := f.spent, fable := f.fable, reset := l.reset }
    else if f.pct.isNone && fair && spent == f.spent then some { f with pct := some l.pct }
    else match f.pct with
      | some p => if l.pct < p then some { f with pct := some l.pct } else none
      | none => none

/-- The rule applied once more, when it still has something to say. -/
def again (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading) : Option Start :=
  match rule fair spent fable f l with
  | some n => some n
  | none => f

/-- The fixed `rebaseTotals`: the rule applied until it settles (the code's loop runs up to 4 times). -/
def settle (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading) : Option Start :=
  again fair spent fable (again fair spent fable (again fair spent fable f l) l) l

theorem sameWindow_refl (a : Option Int) : sameWindow a a = true := by
  cases a <;> simp [sameWindow, near, SLACK]

/-- A start that is settled stays as it is. -/
theorem again_of_fixed (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading)
    (h : rule fair spent fable f l = none) : again fair spent fable f l = f := by
  simp [again, h]

/-- A start settled after `k` more passes is what `settle` gives, and the rule is done with it. -/
theorem settled_after_one (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading)
    (h : rule fair spent fable (again fair spent fable f l) l = none) :
    rule fair spent fable (settle fair spent fable f l) l = none := by
  simp [settle, again_of_fixed _ _ _ _ _ h, h]

theorem settled_after_two (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading)
    (h : rule fair spent fable (again fair spent fable (again fair spent fable f l) l) l = none) :
    rule fair spent fable (settle fair spent fable f l) l = none := by
  simp [settle, again_of_fixed _ _ _ _ _ h, h]

set_option maxHeartbeats 2000000 in
/-- uf-B5: one call settles a start: the rule has nothing more to say after it. -/
theorem settle_is_fixed (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading) :
    rule fair spent fable (settle fair spent fable f l) l = none := by
  apply settled_after_two
  have refl := sameWindow_refl l.reset
  cases f with
  | none =>
    cases hl : l.isReset <;> cases fair <;> simp [again, rule, hl, refl]
  | some f =>
    obtain ⟨fs, ff, fp, frs, fr⟩ := f
    cases hl : l.isReset <;> cases fr <;> cases fair <;>
      cases hw : sameWindow frs l.reset <;> by_cases hs : spent = fs <;>
      rcases fp with _ | p <;>
      first
        | (simp [again, rule, hl, hw, hs, refl]; done)
        | (by_cases hlt : l.pct < p <;> simp [again, rule, hl, hw, hs, hlt, refl] <;> omega)

/-- uf-B5, the code before the fix: one pass was not enough (a new window's start got its % only at
    the next save). -/
theorem one_pass_was_not_enough :
    let l : Reading := { pct := 30, reset := some 900 }
    let f : Start := { spent := 10, fable := 4, isReset := true }
    rule true 10 4 (again true 10 4 (some f) l) l ≠ none := by decide

/-- uf-B3: a start never lies ahead of what was spent. -/
theorem start_not_ahead (fair : Bool) (spent fable : Nat) (f : Option Start) (l : Reading)
    (h : ∀ s, f = some s → s.spent ≤ spent) :
    ∀ n, rule fair spent fable f l = some n → n.spent ≤ spent := by
  intro n hn
  cases f with
  | none => simp [rule] at hn; subst hn; simp
  | some f =>
    have hfs := h f rfl
    obtain ⟨fs, ff, fp, frs, fr⟩ := f
    simp only [rule] at hn
    cases hl : l.isReset <;> cases fr <;> cases fair <;>
      cases hw : sameWindow frs l.reset <;> cases fp <;>
      by_cases hs : spent = fs <;>
      simp [hl, hw, hs] at hn <;>
      (try (subst hn; simp)) <;> (try (simp at hfs; omega)) <;>
      (try (obtain ⟨_, rfl⟩ := hn; simp at hfs ⊢; omega))

/-- uf-B4: after a window reset the start is marked and keeps no %: nothing of the old window counts. -/
theorem reset_marks_start (fair : Bool) (spent fable : Nat) (f : Start) (l : Reading)
    (hl : l.isReset = true) (hf : f.isReset = false) :
    rule fair spent fable (some f) l = some { spent, fable, isReset := true } := by
  simp [rule, hl, hf]

/-- `totalOf`: the total shown, from `turnDelta`'s figure `d` (negative after a reset). -/
def total (d : Option Int) : Option Int :=
  match d with
  | some x => if x < 0 then none else some x
  | none => none

/-- uf-B1: Σ is hidden or not negative. -/
theorem total_not_negative (d : Option Int) : ∀ x, total d = some x → x ≥ 0 := by
  intro x h
  cases d with
  | none => simp [total] at h
  | some v => simp [total] at h; omega

/-- `addSpend` on a running ledger: a lower total is a stale reading and adds nothing. -/
def addSpend (usdPrev spent usd : Nat) : Nat × Nat :=
  if usd ≤ usdPrev then (usdPrev, spent) else (usd, spent + usd - usdPrev)

/-- uf-B2: `spent` only grows. -/
theorem spent_only_grows (usdPrev spent usd : Nat) : (addSpend usdPrev spent usd).2 ≥ spent := by
  unfold addSpend; split <;> simp <;> omega

/-! ## Bars and levels -/

/-- `usageCells`: `full` whole cells (never more than the width), a part glyph only while there is room,
    then padded to the width. The length drawn: -/
def cellsLength (full width : Nat) (hasPart : Bool) : Nat :=
  max (full + (if full < width && hasPart then 1 else 0)) width

/-- uf-C1: the bar is always exactly its width. -/
theorem cells_are_width (full width : Nat) (hasPart : Bool) (h : full ≤ width) :
    cellsLength full width hasPart = width := by
  unfold cellsLength
  by_cases hf : full < width <;> cases hasPart <;> simp [hf] <;> omega

/-- `Math.floor(clamp(pct) / 100 × width)` for whole `pct` in tenths: never more than the width. -/
theorem full_fits (pct width : Nat) : (min pct 1000) * width / 1000 ≤ width := by
  have : min pct 1000 * width ≤ 1000 * width := Nat.mul_le_mul_right width (Nat.min_le_right pct 1000)
  omega

/-- uf-C4: the pace mark's cell is inside the bar. -/
theorem pace_cell_inside (at_ width : Nat) (h : width > 0) : min (width - 1) at_ < width := by omega

/-- `LEVELS`' thresholds, in tenths; the last one is ∞. -/
def level (pct : Int) : Nat :=
  if pct < 250 then 0 else if pct < 500 then 1 else if pct < 750 then 2 else if pct < 900 then 3 else 4

/-- uf-C11: every figure has a level (0..4), negative and huge ones too. -/
theorem level_total (pct : Int) : level pct ≤ 4 := by
  unfold level; repeat (split <;> try omega)

/-- uf-C12: with auto-compact off, the word changes exactly on the top level. -/
theorem off_word_is_top (pct : Int) : (¬ pct < 900) ↔ level pct = 4 := by
  unfold level; constructor <;> intro h <;> repeat (first | omega | split at * | split)

/-- uf-C13: the sparkline's glyph index. -/
theorem spark_index (k : Int) : 0 ≤ max 0 (min 7 k) ∧ max 0 (min 7 k) ≤ 7 := by omega

/-- uf-C14: `barWidth` is 10..30 for every width of the band. -/
theorem bar_width_range (cols : Int) : 10 ≤ max 10 (min 30 (cols - 89)) ∧ max 10 (min 30 (cols - 89)) ≤ 30 := by
  omega

/-- uf-C3: Fable's part of the bar never tops its parent's (`fableShare` ends with a `min`). -/
theorem fable_part_under_parent (parent share : Nat) : min parent (max 1 share) ≤ parent := by omega

/-! ## Where auto-compact runs (`compactOf`, `withCompact` in hooks/state.ts) -/

/-- The band's auto-compact fields: on (`none` before any read) and its window (`none`: the model's). -/
structure Held where
  on : Option Bool
  win : Option Nat
  deriving DecidableEq, Repr

/-- `compactOf`: what one breakdown says (its on/off flag and `rawMaxTokens`). -/
def compactOf (enabled : Bool) (rawMax : Nat) : Held :=
  ⟨some enabled, if enabled && rawMax > 0 then some rawMax else none⟩

/-- `withCompact`: a breakdown with no on/off flag (`none`) keeps what is held (uf-D7). -/
def withCompact (h : Held) : Option (Bool × Nat) → Held
  | none => h
  | some (e, r) => compactOf e r

/-- uf-I3: a window only while on. -/
def Shaped (h : Held) : Prop := h.win ≠ none → h.on = some true

/-- uf-D4: auto-compact off: no window of its own. -/
theorem off_has_no_window (rawMax : Nat) : (compactOf false rawMax).win = none := by simp [compactOf]

/-- uf-I3: every read keeps the shape, from any shaped state (the empty one is: no window). -/
theorem read_keeps_shape (h : Held) (b : Option (Bool × Nat)) (hs : Shaped h) : Shaped (withCompact h b) := by
  cases b with
  | none => exact hs
  | some p =>
    obtain ⟨e, r⟩ := p
    cases e <;> simp [withCompact, compactOf, Shaped]

/-- uf-I4: a second read of the same breakdown changes nothing. -/
theorem read_twice (h : Held) (b : Option (Bool × Nat)) : withCompact (withCompact h b) b = withCompact h b := by
  cases b <;> rfl

/-- uf-I2: reads applied in call order leave the last one's answer, whatever came before
(`compactRuns`: one at a time, so the last call's read is also the last write). -/
theorem last_read_wins (h : Held) (bs : List (Option (Bool × Nat))) (e : Bool) (r : Nat) :
    (bs ++ [some (e, r)]).foldl withCompact h = compactOf e r := by
  simp [List.foldl_append, withCompact]

/-- uf-E1: time left under a minute, or negative, is "<1m" (`Math.floor(ms / 60000) < 1`). -/
theorem under_a_minute (ms : Int) : ms / 60000 < 1 ↔ ms < 60000 := by omega

/-! ## The effort a session is set to (`setEffort`) -/

/-- What the environment says: nothing, a word that is no level, or a level 0..4. -/
inductive Env | empty | other | level (n : Nat)

/-- `setEffort`: levels are 0..4 (low..max); `none` = nothing names one. -/
def setEffort (env : Env) (typed saved ownCap cap : Option Nat) : Option Nat :=
  match env with
  | .other => none
  | _ =>
    let envLevel := match env with | .level n => some n | _ => none
    match envLevel.or (typed.or saved) with
    | none => none
    | some lv =>
      match ownCap.or cap with
      | none => some lv
      | some c => some (min lv c)

/-- uf-F1: the level shown is never over the cap. -/
theorem effort_under_cap (env : Env) (typed saved ownCap cap : Option Nat) (c r : Nat)
    (hc : ownCap.or cap = some c) (hr : setEffort env typed saved ownCap cap = some r) : r ≤ c := by
  unfold setEffort at hr
  cases env with
  | other => simp at hr
  | empty =>
    simp only [hc] at hr
    cases h : (none : Option Nat).or (typed.or saved) with
    | none => simp [h] at hr
    | some lv => simp [h] at hr; omega
  | level n =>
    simp only [hc] at hr
    simp at hr; omega

/-- uf-F1: the result is one of the levels given (0..4 when they all are). -/
theorem effort_is_a_level (env : Env) (typed saved ownCap cap : Option Nat) (r : Nat)
    (henv : ∀ n, env = .level n → n ≤ 4) (ht : ∀ n, typed = some n → n ≤ 4) (hs : ∀ n, saved = some n → n ≤ 4)
    (hr : setEffort env typed saved ownCap cap = some r) : r ≤ 4 := by
  unfold setEffort at hr
  cases env with
  | other => simp at hr
  | empty =>
    cases typed with
    | none =>
      cases saved with
      | none => simp at hr
      | some sv =>
        have := hs sv rfl
        cases hcap : ownCap.or cap <;> simp [hcap] at hr <;> omega
    | some tv =>
      have := ht tv rfl
      cases hcap : ownCap.or cap <;> simp [hcap] at hr <;> omega
  | level n =>
    have := henv n rfl
    cases hcap : ownCap.or cap <;> simp [hcap] at hr <;> omega

/-- uf-F2: the environment wins over a typed level, a typed one over the saved one. -/
theorem env_wins (n : Nat) (typed saved : Option Nat) :
    setEffort (.level n) typed saved none none = some n := by simp [setEffort]

theorem typed_wins (n : Nat) (saved : Option Nat) :
    setEffort .empty (some n) saved none none = some n := by simp [setEffort]

/-- uf-F2: an environment word that is no level ("auto") names none, even over a typed level. -/
theorem other_env_names_none (typed saved ownCap cap : Option Nat) :
    setEffort .other typed saved ownCap cap = none := rfl

end UsageForecast
