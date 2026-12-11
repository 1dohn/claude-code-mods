// Property tests of the hallway maps and the fixed tables: every case of each closed set, on the REAL code. The rule
// ids (po-W4…) came from the proofs folder (Dec 2026).
import { expect, test } from 'claude-code/testing'

import { routeTo } from '../hooks/walk'
import { HOME, SUP } from '../hooks/life'
import { NAME, ROLES, WHO } from '../hooks/office'
import { DESK_SPOTS, DESKS, DOOR, LANES, PATROL_SPOTS, REPORT_SPOTS, SPOTS, SUP_SPOTS, SWEEP_SPOTS, WAIT_SPOTS, type Pt, type SpotId } from '../hooks/layout'
import { AGENT_DESKS, DESK_KIND, DESK_OWNER, REMOTE } from '../hooks/world'

const checker = () => {
  const broken: string[] = []
  return {
    broken,
    check: (rule: string, ok: boolean, detail: () => string) => {
      if (!ok && broken.filter(b => b.startsWith(rule)).length < 3) broken.push(`${rule}: ${detail()}`)
    },
  }
}
const ids = Object.keys(SPOTS) as SpotId[]
const spot = (id: SpotId): { x: number; feet: number; at: Pt; tail: readonly Pt[] } => SPOTS[id]
const key = (p: readonly number[]) => p[0] + ',' + p[1]
const BOSS_ONLY: SpotId[] = ['chair', 'paceL', 'paceR']
const between = (a: Pt, b: Pt): Pt[] => {
  const out: Pt[] = []
  const n = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])
  for (let i = 0; i <= n; i++) out.push([a[0] + Math.sign(b[0] - a[0]) * i, a[1] + Math.sign(b[1] - a[1]) * i])
  return out
}

// po-W4: from every pixel of the floor (anyone may be re-sent mid-walk) to every spot, the way stays on the floor
// and ends at the spot. Two tests, so the two maps are checked side by side.
for (const boss of [false, true]) {
  test(`every spot hangs on a hallway, and a way leads from every floor pixel to it (${boss ? 'the Manager' : 'staff'})`, { timeoutMs: 60_000 }, () => {
    const { check, broken } = checker()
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
      check('po-Y1', lanePx.has(key(s.at)), () => `${id} joins at ${s.at}, not on a hallway`)
      check('po-Y2', s.tail.length <= 1 && s.tail.every(t => t[0] === s.at[0] || t[1] === s.at[1]), () => `${id}'s tail ${JSON.stringify(s.tail)}`)
      const end = s.tail.length ? s.tail[s.tail.length - 1]! : s.at
      check('po-Y2', end[0] === s.x && end[1] === s.feet, () => `${id} stands at ${s.x},${s.feet}, its way ends at ${end}`)
    }
    for (const from of floor) {
      const p = from.split(',').map(Number) as unknown as Pt
      for (const to of mine) {
        const r = routeTo(p, to, boss)
        const s = spot(to)
        const ok =
          r.length >= 1 && key(r[0]!) === from && key(r[r.length - 1]!) === key([s.x, s.feet]) &&
          r.slice(1).every((q, i) => (q[0] === r[i]![0] || q[1] === r[i]![1]) && between(r[i]!, q).every(x => floor.has(key(x))))
        check('po-W4', ok, () => `from ${from} to ${to}: ${JSON.stringify(r)}`)
      }
    }
    check('po-W4', floor.has(key(DOOR)), () => 'the door is off the floor')
    expect(broken).toEqual([])
  })
}

test('the fixed tables agree with each other', () => {
  const { check, broken } = checker()
  // po-Y3: only these spots share a pixel, each pair told apart by who may stand there (`NEAR` in life.ts).
  const byPx = new Map<string, SpotId[]>()
  for (const id of ids) byPx.set(key([spot(id).x, spot(id).feet]), [...(byPx.get(key([spot(id).x, spot(id).feet])) ?? []), id])
  const shared = [...byPx.values()].filter(v => v.length > 1).map(v => v.join('=')).sort().join(' ')
  check('po-Y3', shared === 'door=wait2 sweep7=patrol0 visitCourier=supCourier visitTypist=supTypist', () => 'spots sharing a pixel: ' + shared)
  check('po-Y4', DESKS === 4 && DESK_SPOTS.length === 4 && DESK_KIND.length === 4 && DESK_OWNER.length === 4 && PATROL_SPOTS.length === 4, () => 'a desk table is not 4 long')
  check('po-Y4', AGENT_DESKS.every(i => i >= 0 && i < 4) && new Set(AGENT_DESKS).size === AGENT_DESKS.length, () => 'agent desks ' + AGENT_DESKS)
  check('po-Y4', WAIT_SPOTS.length === 3 && REPORT_SPOTS.length === 2 && SWEEP_SPOTS.length === 10, () => 'line 3, report spots 2, sweep stops 10')
  check('po-L23', DESK_OWNER[1] === 'planner' && HOME.planner === DESK_SPOTS[1] && AGENT_DESKS.includes(1), () => "the Planner's desk is not desk 1 everywhere")
  check('po-L24', (Object.values(SUP) as SpotId[]).every(s => (SUP_SPOTS as readonly string[]).includes(s)) && Object.values(HOME).every(s => SPOTS[s as SpotId] !== undefined), () => 'a look-over or home spot is no spot')
  check('po-O20', new Set(ROLES).size === ROLES.length && ROLES.every(r => NAME[r] !== undefined && WHO[r] !== undefined), () => 'ROLES ' + ROLES)
  check('po-O21', Object.keys(NAME).sort().join() === Object.keys(WHO).sort().join() && Object.keys(NAME).length === ROLES.length + 1, () => 'NAME and WHO differ')
  check('po-O20', REMOTE.every(r => ROLES.includes(r)) && ROLES.filter(r => !REMOTE.includes(r)).every(r => HOME[r] !== undefined), () => 'someone in the office has no place')
  check('po-C3', spot('catDesk1').at[0] > spot('desk1').x && spot('catDesk1').at[0] < spot('desk2').x && spot('catDesk3').at[0] > spot('desk3').x, () => "the cat's desk stops are not at desks 2 and 4")
  expect(broken).toEqual([])
})
