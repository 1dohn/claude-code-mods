// pixel-office, the simulation's fixed tables and pure rules, on the REAL code: every case of each closed set.
//   node .cache/pixel-office-tables.cjs   (run from proofs/)
import type { Office, Role, Mood } from '../../pixel-office/types'
import { describe, fit, fmtDuration, whoFor } from '../../pixel-office/hooks/labels'
import {
  addSec, ascii, EMPTY, endJob, endTurn, NAME, PARTY_SEEN_MS, PARTY_TOTAL_MS, PARTY_TURN_MS, patchSec, realMood, ROLES, setMood, startJob, startTurn, view, WHO,
} from '../../pixel-office/hooks/office'
import { isMeeting, isStream, isUrgent, isWork } from '../../pixel-office/hooks/moods'
import { Calm, isBusy } from '../../pixel-office/hooks/calm'
import { routeTo } from '../../pixel-office/hooks/walk'
import { HOME, SUP } from '../../pixel-office/hooks/life'
import { DESK_SPOTS, DESKS, DOOR, LANES, PATROL_SPOTS, REPORT_SPOTS, SPOTS, SUP_SPOTS, SWEEP_SPOTS, WAIT_SPOTS, type Pt, type SpotId } from '../../pixel-office/hooks/layout'
import { AGENT_DESKS, DESK_KIND, DESK_OWNER, REMOTE, setClock } from '../../pixel-office/hooks/world'
import { check, done, knownBroken, rng } from './lib'
declare const console: any, require: any

setClock({ hour: 10, date: [2026, 6, 1] })
// A party cut short by a dialog between turns is not owed (left open: see RESULTS.md).
knownBroken('po-O7b')
const ids = Object.keys(SPOTS) as SpotId[]
const spot = (id: SpotId): { x: number; feet: number; at: Pt; tail: readonly Pt[] } => SPOTS[id]
const key = (p: readonly number[]) => p[0] + ',' + p[1]

/* ===== the hallway maps (po-W4, po-W5, po-Y1, po-Y2, po-Y3) ===== */

const BOSS_ONLY: SpotId[] = ['chair', 'paceL', 'paceR']
const between = (a: Pt, b: Pt): Pt[] => {
  const out: Pt[] = []
  const n = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])
  for (let i = 0; i <= n; i++) out.push([a[0] + Math.sign(b[0] - a[0]) * i, a[1] + Math.sign(b[1] - a[1]) * i])
  return out
}
for (const boss of [false, true]) {
  const lanes = LANES.filter(l => boss || !(l as { boss?: boolean }).boss)
  const floor = new Set<string>()
  for (const l of lanes) for (const p of between(l.a, l.b)) floor.add(key(p))
  const lanePx = new Set(floor)
  for (const id of ids) {
    const s = spot(id)
    let prev = s.at
    for (const t of s.tail) {
      for (const p of between(prev, t)) floor.add(key(p))
      prev = t
    }
  }
  const mine = ids.filter(id => boss || !BOSS_ONLY.includes(id))
  for (const id of mine) {
    const s = spot(id)
    // po-Y1: the spot hangs on a hallway this walker may use. po-Y2: its tail is one straight piece.
    check('po-Y1', lanePx.has(key(s.at)), () => `${id} joins at ${s.at}, not on a hallway (${boss ? 'the Manager' : 'staff'})`)
    check('po-Y2', s.tail.length <= 1 && s.tail.every(t => t[0] === s.at[0] || t[1] === s.at[1]), () => `${id}'s tail ${JSON.stringify(s.tail)}`)
    const end = s.tail.length ? s.tail[s.tail.length - 1]! : s.at
    check('po-Y2', end[0] === s.x && end[1] === s.feet, () => `${id} stands at ${s.x},${s.feet}, its way ends at ${end}`)
  }
  // po-W4: from every pixel of the floor (anyone may be re-sent in the middle of a walk) to every spot.
  for (const from of floor) {
    const p = from.split(',').map(Number) as unknown as Pt
    for (const to of mine) {
      const r = routeTo(p, to, boss)
      const s = spot(to)
      const ok =
        r.length >= 1 && key(r[0]!) === from && key(r[r.length - 1]!) === key([s.x, s.feet]) &&
        r.slice(1).every((q, i) => (q[0] === r[i]![0] || q[1] === r[i]![1]) && between(r[i]!, q).every(x => floor.has(key(x))))
      check('po-W4', ok, () => `${boss ? 'the Manager' : 'staff'} from ${from} to ${to}: ${JSON.stringify(r)}`)
    }
  }
  check('po-W4', floor.has(key(DOOR)), () => 'the door is off the floor')
}
// po-Y3: which spots share a pixel. Four pairs do, by design; each is told apart by who may stand there
// (po-L6, po-L7 in pixel-office-sim.ts check that no two people ever do).
const byPx = new Map<string, SpotId[]>()
for (const id of ids) byPx.set(key([spot(id).x, spot(id).feet]), [...(byPx.get(key([spot(id).x, spot(id).feet])) ?? []), id])
const shared = [...byPx.values()].filter(v => v.length > 1).map(v => v.join('=')).sort().join(' ')
check('po-Y3', shared === 'door=wait2 sweep7=patrol0 visitCourier=supCourier visitTypist=supTypist', () => 'spots sharing a pixel: ' + shared)

/* ===== tables that must agree (po-Y4, po-L23, po-L24, po-O20, po-O21, po-C3) ===== */

check('po-Y4', DESKS === 4 && DESK_SPOTS.length === 4 && DESK_KIND.length === 4 && DESK_OWNER.length === 4 && PATROL_SPOTS.length === 4, () => 'a desk table is not 4 long')
check('po-Y4', AGENT_DESKS.every(i => i >= 0 && i < 4) && new Set(AGENT_DESKS).size === AGENT_DESKS.length, () => 'agent desks ' + AGENT_DESKS)
check('po-Y4', WAIT_SPOTS.length === 3 && REPORT_SPOTS.length === 2 && SWEEP_SPOTS.length === 10, () => 'line 3, report spots 2, sweep stops 10')
check('po-L23', DESK_OWNER[1] === 'planner' && HOME.planner === DESK_SPOTS[1] && AGENT_DESKS.includes(1), () => "the Planner's desk is not desk 1 everywhere")
check('po-L24', (Object.values(SUP) as SpotId[]).every(s => (SUP_SPOTS as readonly string[]).includes(s)) && Object.values(HOME).every(s => SPOTS[s as SpotId] !== undefined), () => 'a look-over or home spot is no spot')
check('po-O20', new Set(ROLES).size === ROLES.length && ROLES.every(r => NAME[r] !== undefined && WHO[r] !== undefined), () => 'ROLES ' + ROLES)
check('po-O21', Object.keys(NAME).sort().join() === Object.keys(WHO).sort().join() && Object.keys(NAME).length === ROLES.length + 1, () => 'NAME and WHO differ')
check('po-O20', REMOTE.every(r => ROLES.includes(r)) && ROLES.filter(r => !REMOTE.includes(r)).every(r => HOME[r] !== undefined), () => 'someone in the office has no place')
check('po-C3', spot('catDesk1').at[0] > spot('desk1').x && spot('catDesk1').at[0] < spot('desk2').x && spot('catDesk3').at[0] > spot('desk3').x, () => "the cat's desk stops are not at desks 2 and 4")

/* ===== tools and words (po-B1, po-B2, po-B3, po-O15) ===== */

const src: string = require('fs').readFileSync('../pixel-office/hooks/labels.ts', 'utf8')
const sets = [...src.matchAll(/^const (ARCHIVE|TYPE|IT|RESEARCH|PLAN|LIBRARY|MANAGER) = new Set\(\[([^\]]*)\]\)/gm)].map(m => [m[1]!, m[2]!.split(',').map(s => s.trim().replace(/'/g, '')).filter(Boolean)] as const)
check('po-B1', sets.length === 7, () => 'found ' + sets.length + ' tool sets')
const owner = new Map<string, string>()
for (const [name, tools] of sets)
  for (const t of tools) {
    check('po-B1', !owner.has(t), () => `${t} is in ${owner.get(t)} and ${name}`)
    owner.set(t, name)
    // po-B2: a job's worker is the Manager only for the Manager's own tools.
    const l = describe(t, { command: 'ls', file_path: '/p/a', description: 'x' }, '/p')
    check('po-B2', (l.who === 'manager') === (name === 'MANAGER') && l.who === (t === 'Bash' || t === 'PowerShell' ? l.who : whoFor(t)), () => `${t} goes to ${l.who}`)
  }
const WORDS = ['', 'a', 'auth.ts', 'báo-cáo.md', 'Đường dẫn rất dài/tới/tệp.ts', '✓ done · 3 × 4 … ✗', '😀😀😀😀😀😀', 'x'.repeat(300), 'tab\there', '日本語のファイル名.txt']
for (const s of WORDS)
  for (let n = 0; n <= 40; n++) {
    if (n >= 1) check('po-B3', Array.from(fit(s, n)).length <= n, () => `fit(${JSON.stringify(s)}, ${n}) is ${Array.from(fit(s, n)).length} long`)
    if (n >= 2) check('po-O15', ascii(s, n).length <= n && /^[\x20-\x7e]*$/.test(ascii(s, n)), () => `ascii(${JSON.stringify(s)}, ${n}) = ${JSON.stringify(ascii(s, n))}`)
  }

/* ===== moods (po-M1, po-K1, po-O9, po-O10, po-O11) ===== */

const MOODS = ['idle', 'think', 'write', 'work', 'permission', 'ask', 'plan', 'done', 'stopped', 'hold'] as const
for (const m of MOODS) {
  check('po-M1', !isStream(m) || isWork(m), () => m + ' streams but is not work')
  check('po-M1', !isMeeting(m) || isWork(m), () => m + ' is a meeting mood but not work')
  check('po-M1', (isUrgent(m) && isWork(m)) === (m === 'permission' || m === 'ask'), () => m + ': urgent and work')
  check('po-M1', m !== 'idle' || !(isStream(m) || isWork(m) || isUrgent(m) || isMeeting(m)), () => 'idle is in a set')
}
const rand = rng(11)
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!
{
  // po-K1: what the Manager shows is a busy mood exactly when the real one is, whatever the moods and the gaps.
  const calm = new Calm()
  let now = 5_000
  for (let i = 0; i < 200_000; i++) {
    now += pick([125, 125, 125, 250, 2_000])
    const real = pick(MOODS)
    const shown = calm.step(real, now)
    check('po-K1', isBusy(shown) === isBusy(real) && (isBusy(real) || shown === real), () => `real ${real}, shown ${shown}`)
  }
}

/* ===== the stored office under any events (po-O1..O11, po-O17) ===== */

const STORED: Mood[] = ['idle', 'think', 'write', 'work', 'permission', 'ask', 'done', 'stopped', 'hold']
for (let run = 0; run < 300; run++) {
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
    check('po-O1', new Set(o.jobs.map(j => j.id)).size === o.jobs.length && o.jobs.length <= 40, () => `${o.jobs.length} jobs, ids ${o.jobs.map(j => j.id)}`)
    check('po-O2', (o.recent ?? []).length <= 30, () => `${o.recent?.length} finished jobs kept`)
    check('po-O3', o.secs.length <= 60, () => `${o.secs.length} agents on record`)
    // (Over the cap, a running agent goes only when no finished one is left to go first.)
    const lost = before.secs.filter(s => !o.secs.some(x => x.id === s.id))
    check('po-O3', lost.every(s => s.status === 'done' || s.status === 'fail') || !o.secs.some(s => s.status === 'done' || s.status === 'fail') || o.secs.length < before.secs.length, () => `dropped ${lost.map(s => s.id + ' ' + s.status)} with finished ones on record`)
    for (const s of o.secs) if (!before.secs.some(x => x.id === s.id)) {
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

/* ===== the party (po-O8 = po-B4, po-O7) ===== */

const secondsOf = (s: string) => [...s.matchAll(/(\d+)([hms])/g)].reduce((n, m) => n + Number(m[1]) * (m[2] === 'h' ? 3600 : m[2] === 'm' ? 60 : 1), 0)
for (let ms = 0; ms < PARTY_TOTAL_MS; ms += 7) {
  const party = !!endTurn({ ...startTurn(EMPTY, 1), workMs: 0 }, 'answer', false, ms, 1).party
  // The party's 2 minutes are the seconds the list shows: "Done in 2m 0s" parties, "Done in 1m 59s" does not.
  check('po-O8', party === secondsOf(fmtDuration(ms)) * 1000 >= PARTY_TURN_MS, () => `${ms} ms: "${fmtDuration(ms)}", party ${party}`)
}
{
  // po-O7: cut off by a new turn within 4 s, the party is owed (the next done turn has it); seen, the count starts over.
  const done = endTurn(startTurn(EMPTY, 1), 'answer', false, PARTY_TURN_MS, 1_000)
  check('po-O7', !!done.party, () => 'a 2 min turn has no party')
  const cut = startTurn(done, 1_000 + PARTY_SEEN_MS - 1)
  check('po-O7', !!endTurn(cut, 'answer', false, 1_000, 9_000).party, () => 'a party cut off at once is not owed')
  const seen = startTurn(done, 1_000 + PARTY_SEEN_MS)
  check('po-O7', !endTurn(seen, 'answer', false, 1_000, 9_000).party && seen.workMs === 0, () => 'a party seen is had again')
  // po-O7b: a "Question?" notice 1 s after the party turn ends cuts the party just the same; then it is not owed.
  const asked = startTurn(setMood(done, 'ask', 2_000, 'Needs your input'), 3_000)
  check('po-O7b', !!endTurn(asked, 'answer', false, 1_000, 9_000).party, () => 'a party cut off after 1 s by a "Question?" between turns is not owed: the next done turn has none')
  // po-M2: a "Question?" between turns stays until the next turn starts (by design: nothing else follows it).
  check('po-M2', realMood(setMood(done, 'ask', 2_000), 600_000) === 'ask' && startTurn(setMood(done, 'ask', 2_000), 3_000).mood === 'think', () => 'a question between turns')
}
done()
