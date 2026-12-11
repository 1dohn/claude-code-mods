// Property tests: seeded random orders of events (your message, a wake-up, Claude stopping, a turn that failed,
// a dialog waiting, an alert passed on, another window playing, a clock set back) on the REAL mod, each against a
// small model of the rules. The ids (pt-P2…) name each rule (they came from the proofs folder, Dec 2026).
import { expect, mock, test } from 'claude-code/testing'

import { COOLDOWN_MS, LAST_PLAYED_KEY, LAST_RELAYED_KEY, MIN_WORK_MS, RELAY_COVER_MS, SETTLE_MS } from '../hooks/register'

const START = Date.parse('2026-10-11T10:00:00Z')

/** A seeded random number in 0..1 (mulberry32): the same cases every run. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

type Event = 'prompt' | 'wake' | 'stop' | 'failure' | 'ask' | 'relay' | 'other plays' | 'other relays' | 'clock set back' | 'wait'
const EVENTS: readonly Event[] = ['prompt', 'wake', 'stop', 'failure', 'ask', 'relay', 'other plays', 'other relays', 'clock set back', 'wait', 'wait', 'wait']
const WAITS = [0, 500, SETTLE_MS - 1, SETTLE_MS, 3000, COOLDOWN_MS, 6000, MIN_WORK_MS, 12_000]

/**
 * The rules, as a model: when the tag must play. A time ahead of now counts as never (pt-P7); a finish plays after
 * SETTLE_MS unless a turn starts first (pt-P1, pt-P5), and only after MIN_WORK_MS of work or an unknown start (pt-P3,
 * pt-P4); one play per COOLDOWN_MS in this window, a passed-on alert also after any window's play, a dialog's
 * alert not within RELAY_COVER_MS of any passed-on one (pt-P2, pt-P8).
 */
class Model {
  plays: number[] = []
  own = -Infinity
  ownRelay = -Infinity
  shared = -Infinity
  sharedRelay = -Infinity
  work: number | undefined
  finish: { at: number; stoppedAt: number } | undefined
  within = (now: number, at: number, ms: number) => now - at >= 0 && now - at < ms
  play(now: number, why: 'done' | 'ask' | 'relay') {
    if (this.within(now, this.own, COOLDOWN_MS)) return
    if (why === 'relay' && this.within(now, this.shared, COOLDOWN_MS)) return
    if (why === 'ask' && (this.within(now, this.ownRelay, RELAY_COVER_MS) || this.within(now, this.sharedRelay, RELAY_COVER_MS))) return
    this.own = this.shared = now
    if (why === 'relay') this.ownRelay = this.sharedRelay = now
    this.plays.push(now)
  }
  turn(now: number) {
    this.finish = undefined
    this.work ??= now
  }
  wait(from: number, ms: number) {
    const f = this.finish
    if (!f || f.at > from + ms) return
    this.finish = undefined
    const started = this.work
    this.work = undefined
    if (started !== undefined && this.within(f.stoppedAt, started, MIN_WORK_MS)) return
    this.play(f.at, 'done')
  }
}

for (let run = 0; run < 40; run++) {
  test(`seeded event order ${run}: the tag plays exactly when the rules say`, async ($, on) => {
    const r = rng(1000 + run)
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!
    let now = START
    const clock = mock.clock(on, { now: START })
    const stored: Record<string, unknown> = {}
    on('store.get', ($, e) => ({ value: stored[e.key] }))
    on('store.set', ($, e) => {
      stored[e.key] = e.value
      return { value: undefined }
    })
    const plays: number[] = []
    on('audio.play', () => {
      plays.push(now)
      return { value: undefined }
    })
    on('agent.list', () => ({ value: [] }))
    on('turn.start', ($, e) => ({ turnId: e.turnId }))
    on('classic.Stop', () => ({}))
    on('classic.StopFailure', () => ({}))
    on('classic.Notification', () => ({}))
    on('classic.UserPromptSubmit', () => ({}))

    const m = new Model()
    const log: string[] = []
    // Waits, one timer at a time, so each play is seen at the time it happened.
    const wait = async (ms: number) => {
      const f = m.finish
      if (f && f.at <= now + ms) {
        const first = f.at - now
        m.wait(now, first)
        // Moved first: a play the timer starts is stamped with the time it fires.
        now += first
        await clock.advance(first)
        ms -= first
      }
      now += ms
      await clock.advance(ms)
    }
    for (let step = 0; step < 40; step++) {
      const event = pick(EVENTS)
      log.push(event)
      if (event === 'prompt') {
        m.work = now
        m.turn(now)
        await $.classic.UserPromptSubmit({ prompt: 'go' } as never)
        await $.turn.start({ text: 'go', turnId: 't' + step })
      } else if (event === 'wake') {
        m.turn(now)
        await $.turn.start({ text: '', turnId: 't' + step })
      } else if (event === 'stop' || event === 'failure') {
        m.finish = { at: now + SETTLE_MS, stoppedAt: now }
        if (event === 'stop') await $.classic.Stop({ stop_hook_active: false } as never)
        else await $.classic.StopFailure({ error: 'rate_limit' } as never)
      } else if (event === 'ask' || event === 'relay') {
        m.play(now, event)
        await $.classic.Notification({ message: 'm', notification_type: event === 'ask' ? 'permission_prompt' : 'agent_needs_input' } as never)
      } else if (event === 'other plays') {
        m.shared = now
        stored[LAST_PLAYED_KEY] = now
      } else if (event === 'other relays') {
        m.shared = m.sharedRelay = now
        stored[LAST_PLAYED_KEY] = stored[LAST_RELAYED_KEY] = now
      } else if (event === 'clock set back') {
        // Another window's record from a clock that ran ahead: it must never mute this one (pt-P7).
        m.shared = m.sharedRelay = now + 60_000
        stored[LAST_PLAYED_KEY] = stored[LAST_RELAYED_KEY] = now + 60_000
      } else await wait(pick(WAITS))
    }
    await wait(SETTLE_MS)
    // pt-P2: two plays of this window are COOLDOWN_MS apart.
    for (let i = 1; i < plays.length; i++) expect(plays[i]! - plays[i - 1]!).toBeGreaterThanOrEqual(COOLDOWN_MS)
    expect({ plays: plays.map(t => t - START), events: log }).toEqual({ plays: m.plays.map(t => t - START), events: log })
  })
}
