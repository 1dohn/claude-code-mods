// Property tests of the stored office and its pure rules: the REAL office.ts, labels.ts, moods.ts and calm.ts on
// closed sets and on seeded random events. The rule ids (po-O1…) came from the proofs folder (Dec 2026).
import { expect, test } from 'claude-code/testing'

import type { Office, Mood } from '../types'
import { describe, fit, fmtDuration, TOOL_SETS, whoFor } from '../hooks/labels'
import {
  addSec, ascii, EMPTY, endJob, endTurn, PARTY_SEEN_MS, PARTY_TOTAL_MS, PARTY_TURN_MS, patchSec, realMood, ROLES, setMood, startJob, startTurn, view,
} from '../hooks/office'
import { isMeeting, isStream, isUrgent, isWork } from '../hooks/moods'
import { Calm, isBusy } from '../hooks/calm'
import { seeded } from './scenario'

const checker = () => {
  const broken: string[] = []
  return {
    broken,
    check: (rule: string, ok: boolean, detail: () => string) => {
      if (!ok && broken.filter(b => b.startsWith(rule)).length < 3) broken.push(`${rule}: ${detail()}`)
    },
  }
}
const MOODS = ['idle', 'think', 'write', 'work', 'permission', 'ask', 'plan', 'done', 'stopped', 'hold'] as const

test('tools go to one worker each; words fit; the mood sets nest', () => {
  const { check, broken } = checker()
  // po-B1: no tool in two sets; po-B2: a job's worker is the Manager only for the Manager's own tools.
  const owner = new Map<string, string>()
  for (const [name, tools] of Object.entries(TOOL_SETS))
    for (const t of tools) {
      check('po-B1', !owner.has(t), () => `${t} is in ${owner.get(t)} and ${name}`)
      owner.set(t, name)
      const l = describe(t, { command: 'ls', file_path: '/p/a', description: 'x' }, '/p')
      check('po-B2', (l.who === 'manager') === (name === 'MANAGER') && l.who === (t === 'Bash' || t === 'PowerShell' ? l.who : whoFor(t)), () => `${t} goes to ${l.who}`)
    }
  expect(Object.keys(TOOL_SETS)).toHaveLength(7)
  // po-B3: `fit` never goes over; po-O15: `ascii` is printable ASCII and never over.
  const WORDS = ['', 'a', 'auth.ts', 'báo-cáo.md', 'Đường dẫn rất dài/tới/tệp.ts', '✓ done · 3 × 4 … ✗', '😀😀😀😀😀😀', 'x'.repeat(300), 'tab\there', '日本語のファイル名.txt']
  for (const s of WORDS)
    for (let n = 0; n <= 40; n++) {
      if (n >= 1) check('po-B3', Array.from(fit(s, n)).length <= n, () => `fit(${JSON.stringify(s)}, ${n}) is ${Array.from(fit(s, n)).length} long`)
      if (n >= 2) check('po-O15', ascii(s, n).length <= n && /^[\x20-\x7e]*$/.test(ascii(s, n)), () => `ascii(${JSON.stringify(s)}, ${n}) = ${JSON.stringify(ascii(s, n))}`)
    }
  // po-M1: streaming and meeting moods are work; urgent work is exactly a dialog; idle is in no set.
  for (const m of MOODS) {
    check('po-M1', !isStream(m) || isWork(m), () => m + ' streams but is not work')
    check('po-M1', !isMeeting(m) || isWork(m), () => m + ' is a meeting mood but not work')
    check('po-M1', (isUrgent(m) && isWork(m)) === (m === 'permission' || m === 'ask'), () => m + ': urgent and work')
    check('po-M1', m !== 'idle' || !(isStream(m) || isWork(m) || isUrgent(m) || isMeeting(m)), () => 'idle is in a set')
  }
  // po-K1: the Manager shows a busy mood exactly when the real one is, whatever the moods and the gaps.
  const rand = seeded(11)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!
  const calm = new Calm()
  let now = 5_000
  for (let i = 0; i < 20_000; i++) {
    now += pick([125, 125, 125, 250, 2_000])
    const real = pick(MOODS)
    const shown = calm.step(real, now)
    check('po-K1', isBusy(shown) === isBusy(real) && (isBusy(real) || shown === real), () => `real ${real}, shown ${shown}`)
  }
  expect(broken).toEqual([])
})

test('the stored office under seeded random events keeps its limits and its moods', { timeoutMs: 30_000 }, () => {
  const { check, broken } = checker()
  const rand = seeded(17)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!
  const STORED: Mood[] = ['idle', 'think', 'write', 'work', 'permission', 'ask', 'done', 'stopped', 'hold']
  for (let run = 0; run < 30; run++) {
    let now = 1_000_000
    let o: Office = { ...EMPTY, lastActivity: run % 5 ? now : 0, moodAt: now }
    const orders = new Set<number>()
    let n = 0
    for (let i = 0; i < 400; i++) {
      now += pick([125, 125, 1_000, 30_000, 700_000])
      const r = rand()
      const before = o
      if (r < 0.12) o = startTurn(o, now)
      else if (r < 0.22) o = endTurn(o, pick(['answer', 'aborted', 'error', 'refusal']), rand() < 0.2, Math.floor((rand() - 0.1) * 400_000), now)
      else if (r < 0.42) o = startJob(o, { id: 't' + (rand() < 0.2 ? n : n++), role: pick(ROLES), short: 'a', full: 'A', startedAt: now, ...(rand() < 0.2 ? { brief: true } : {}) })
      else if (r < 0.6) {
        const j = o.jobs.length ? pick(o.jobs) : undefined
        o = endJob(o, j?.id ?? 'gone', j?.role ?? pick(ROLES), { short: 'a', full: 'A', err: rand() < 0.1, denied: rand() < 0.05, endedAt: now })
      } else if (r < 0.8) {
        // (Up to 70 running at once, more than the record holds.)
        for (let k = rand() < 0.1 ? 70 : 1; k > 0; k--) o = addSec(o, { id: 'ag' + n++, name: 'Explore', task: 't', short: 's', full: 'f', status: 'run', startedAt: now, endedAt: null, teammate: rand() < 0.2 })
      } else if (r < 0.9 && o.secs.length) {
        const s = pick(o.secs)
        o = patchSec(o, s.id, rand() < 0.7 ? { status: pick(['done', 'fail', 'idle'] as const), endedAt: now } : { status: 'run', endedAt: null })
      } else if (r < 0.95) o = setMood(o, pick(STORED), now)
      else o = { ...o, plan: !o.plan }
      // po-O1..O3: unique jobs, at most 40; at most 30 finished kept; at most 60 agents, finished ones dropped first.
      check('po-O1', new Set(o.jobs.map(j => j.id)).size === o.jobs.length && o.jobs.length <= 40, () => `${o.jobs.length} jobs`)
      check('po-O2', (o.recent ?? []).length <= 30, () => `${o.recent?.length} finished jobs kept`)
      check('po-O3', o.secs.length <= 60, () => `${o.secs.length} agents on record`)
      const lost = before.secs.filter(s => !o.secs.some(x => x.id === s.id))
      check('po-O3', lost.every(s => s.status === 'done' || s.status === 'fail') || !o.secs.some(s => s.status === 'done' || s.status === 'fail') || o.secs.length < before.secs.length, () => `dropped ${lost.map(s => s.id + ' ' + s.status)} with finished ones on record`)
      // po-O4: each new agent a new order number.
      for (const s of o.secs)
        if (!before.secs.some(x => x.id === s.id)) {
          check('po-O4', !orders.has(s.order), () => `order ${s.order} given twice`)
          orders.add(s.order)
        }
      check('po-O4', new Set(o.secs.map(s => s.order)).size === o.secs.length, () => 'two agents with one order number')
      check('po-O6', (o.workMs ?? 0) >= 0, () => 'workMs ' + o.workMs)
      const v = view(o, now + pick([0, 125, 3_000, 9_000, 20_000, 700_000]))
      check('po-O7', !v.party || v.mood === 'done', () => 'a party while ' + v.mood)
      check('po-O9', v.frozen === (v.mood === 'stopped'), () => `frozen ${v.frozen}, mood ${v.mood}`)
      check('po-O10', !v.night || (!o.turnActive && o.lastActivity > 0), () => 'night with a turn on, or in a new session')
      check('po-O11', v.mood !== 'plan' || (o.plan && o.turnActive), () => 'mood plan with no turn or no plan mode')
      check('po-O11', !isStream(v.mood) || o.turnActive, () => `mood ${v.mood} with no turn on`)
      check('po-O5', v.secs.every(s => s.status !== 'run' || s.endedAt === null), () => 'a running agent with an end time')
    }
  }
  expect(broken).toEqual([])
})

test('the party: 2 minutes as the list counts them; owed when cut off at once, not when seen', () => {
  const { check, broken } = checker()
  const secondsOf = (s: string) => [...s.matchAll(/(\d+)([hms])/g)].reduce((n, m) => n + Number(m[1]) * (m[2] === 'h' ? 3600 : m[2] === 'm' ? 60 : 1), 0)
  // po-O8: "Done in 2m 0s" parties, "Done in 1m 59s" does not: every ms near the edge, a stride elsewhere.
  for (let ms = 0; ms < PARTY_TOTAL_MS; ms += Math.abs(ms - PARTY_TURN_MS) < 2_000 ? 1 : 97) {
    const party = !!endTurn({ ...startTurn(EMPTY, 1), workMs: 0 }, 'answer', false, ms, 1).party
    check('po-O8', party === secondsOf(fmtDuration(ms)) * 1000 >= PARTY_TURN_MS, () => `${ms} ms: "${fmtDuration(ms)}", party ${party}`)
  }
  // po-O7: cut off by a new turn within 4 s, the party is owed (the next done turn has it); seen, the count starts over.
  const done = endTurn(startTurn(EMPTY, 1), 'answer', false, PARTY_TURN_MS, 1_000)
  check('po-O7', !!done.party, () => 'a 2 min turn has no party')
  const cut = startTurn(done, 1_000 + PARTY_SEEN_MS - 1)
  check('po-O7', !!endTurn(cut, 'answer', false, 1_000, 9_000).party, () => 'a party cut off at once is not owed')
  const seen = startTurn(done, 1_000 + PARTY_SEEN_MS)
  check('po-O7', !endTurn(seen, 'answer', false, 1_000, 9_000).party && seen.workMs === 0, () => 'a party seen is had again')
  // po-M2: a "Question?" between turns stays until the next turn starts.
  check('po-M2', realMood(setMood(done, 'ask', 2_000), 600_000) === 'ask' && startTurn(setMood(done, 'ask', 2_000), 3_000).mood === 'think', () => 'a question between turns')
  expect(broken).toEqual([])
  // po-O7b, left open (the user: known, not fixed): a "Question?" 1 s after the party turn ends cuts the party, and
  // then it is not owed. When this starts to fail, the case was fixed: turn it into a rule above.
  const asked = startTurn(setMood(done, 'ask', 2_000, 'Needs your input'), 3_000)
  expect(!!endTurn(asked, 'answer', false, 1_000, 9_000).party).toBe(false)
})
