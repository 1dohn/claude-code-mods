/-!
# producer-tag: the mute rules (`play`, `within`, `finish` in hooks/register.ts)

Times are whole milliseconds. A recorded time is `none` when nothing was recorded
(`-Infinity` in the code: `now - -Infinity` is `Infinity`, never `< ms`).
-/
namespace ProducerTag

abbrev Time := Option Int

def COOLDOWN : Int := 4000
def MIN_WORK : Int := 10000
def RELAY_COVER : Int := 10000

/-- `within(now, at, ms)`: `at` is less than `ms` before `now`. -/
def within (now : Int) (t : Time) (ms : Int) : Bool :=
  match t with
  | none => false
  | some t => decide (now - t ≥ 0 ∧ now - t < ms)

/-- `Math.max` of two recorded times. -/
def later : Time → Time → Time
  | none, b => b
  | a, none => a
  | some a, some b => some (max a b)

inductive Why | done | ask | relay
  deriving DecidableEq

/-- The fixed `playNow`: true when the play stays quiet. Each time is checked alone. -/
def muted (why : Why) (now : Int) (played sharedPlayed relayed sharedRelayed : Time) : Bool :=
  within now played COOLDOWN ||
    match why with
    | .done => false
    | .relay => within now sharedPlayed COOLDOWN
    | .ask => within now relayed RELAY_COVER || within now sharedRelayed RELAY_COVER

/-- The code before the fix: the later of the two times was checked. -/
def mutedOld (why : Why) (now : Int) (played sharedPlayed relayed sharedRelayed : Time) : Bool :=
  match why with
  | .done => within now played COOLDOWN
  | .relay => within now (later played sharedPlayed) COOLDOWN
  | .ask => within now played COOLDOWN || within now (later relayed sharedRelayed) RELAY_COVER

/-- pt-P7: a time ahead of now never mutes. -/
theorem future_never_mutes (now t ms : Int) (h : t > now) : within now (some t) ms = false := by
  simp [within]; omega

/-- pt-P7: nothing recorded never mutes. -/
theorem never_never_mutes (now ms : Int) : within now none ms = false := rfl

/-- `within`, spelled out. -/
theorem within_iff (now t ms : Int) : within now (some t) ms = true ↔ t ≤ now ∧ now < t + ms := by
  simp [within]; omega

/-- pt-P8: a finish is muted by this window's own last play only. -/
theorem done_muted (now : Int) (p sp r sr : Time) :
    muted .done now p sp r sr = within now p COOLDOWN := by
  simp [muted]

/-- pt-P8: a passed-on alert is muted for 4 s after a play of any window. -/
theorem relay_muted (now : Int) (p sp r sr : Time) :
    muted .relay now p sp r sr = (within now p COOLDOWN || within now sp COOLDOWN) := by
  simp [muted]

/-- pt-P8: a dialog's alert is muted by this window's last play (4 s) and by any window's passed-on alert (10 s). -/
theorem ask_muted (now : Int) (p sp r sr : Time) :
    muted .ask now p sp r sr
      = (within now p COOLDOWN || (within now r RELAY_COVER || within now sr RELAY_COVER)) := by
  simp [muted]

/-- pt-P2 (with the one-at-a-time chain): whatever plays is at least 4 s after this window's last play,
    when the clock did not go back. -/
theorem plays_are_apart (why : Why) (now last : Int) (sp r sr : Time) (hclock : last ≤ now)
    (h : muted why now (some last) sp r sr = false) : now - last ≥ COOLDOWN := by
  have h1 : within now (some last) COOLDOWN = false := by
    simp only [muted, Bool.or_eq_false_iff] at h; exact h.1
  simp [within] at h1; omega

/-- The break the fix closed: this window played 1 s ago, the store holds a time ahead of now
    (the clock was set back): the old code let a passed-on alert play. The new one mutes it. -/
theorem old_relay_break :
    mutedOld .relay 1000 (some 0) (some 60000) none none = false
      ∧ muted .relay 1000 (some 0) (some 60000) none none = true := by decide

/-- `finish`'s timer: does the settled finish play? -/
def finishPlays (stoppedAt : Int) (start : Time) : Bool :=
  !(start.isSome && within stoppedAt start MIN_WORK)

/-- pt-P3: a finish plays exactly when the work's start is unknown, the work took 10 s or more,
    or the start is ahead of the stop (the clock was set back). -/
theorem finish_plays_iff (stoppedAt : Int) (start : Time) :
    finishPlays stoppedAt start = true
      ↔ start = none ∨ ∃ t, start = some t ∧ (stoppedAt - t ≥ MIN_WORK ∨ stoppedAt < t) := by
  cases start with
  | none => simp [finishPlays]
  | some t => simp [finishPlays, within]; omega

end ProducerTag
