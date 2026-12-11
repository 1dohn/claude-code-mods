// A hostile office day on the REAL code (office.ts, walk.ts, life.ts): bursts of up to 14 agents at once, jobs by
// the dozen, a /clear in the middle of a turn, reloads (a new BigSim over the same stored office), Esc, nights, the
// Janitor at any time. Every rule is checked every tick: by the PIXEL (two people on one pixel though their spots have
// different names), desks that can never be given again, a report with nothing new to report, a lightbulb with no
// thinking before it. The rule ids (po-L6…) came from the proofs folder (Dec 2026). Run by hostile-*.test.ts.
import type { Office, Role } from '../types'
import { describe } from '../hooks/labels'
import { addSec, EMPTY, endJob, endStatus, endTurn, fitRows, lines, NIGHT_MS, patchSec, ROLES, setMood, startJob, startTurn, view } from '../hooks/office'
import { BigSim } from '../hooks/walk'
import { Calm } from '../hooks/calm'
import { setClock, REMOTE } from '../hooks/world'
import { DESK_SPOTS, LANES, SPOTS, WAIT_SPOTS, among, type Pt, type SpotId } from '../hooks/layout'
import { seeded } from './scenario'
import { TEST_CLOCK } from './helpers'

/** Runs one hostile day per seed for `TICKS` ticks; gives back what broke (the first few cases of each rule) and what the days covered. */
export function hostileDays(seeds: readonly number[], TICKS: number): { broken: string[]; seen: Map<string, number> } {
  const broken: string[] = []
  const check = (rule: string, ok: boolean, detail: () => string) => {
    if (!ok && broken.filter(b => b.startsWith(rule)).length < 3) broken.push(`${rule}: ${detail()}`)
  }
  const TOOLS: [string, Record<string, unknown>][] = [
    ['Read', { file_path: '/p/a.ts' }], ['Read', { file_path: '/p/b.ts' }], ['Grep', { pattern: 'x' }], ['Bash', { command: 'npm test' }],
    ['Bash', { command: 'git push' }], ['Bash', { command: 'git push' }], ['Bash', { command: 'curl -sI localhost' }], ['Bash', { command: 'sleep 9', run_in_background: true }],
    ['Edit', { file_path: '/p/a.ts' }], ['Write', { file_path: '/p/n.md' }], ['WebSearch', { query: 'q' }], ['TodoWrite', {}], ['Skill', { skill: 's' }],
    ['SendMessage', { to: 't' }], ['Agent', { description: 'dig' }],
  ]
  const DATES: [number, number, number][] = [[2026, 6, 1], [2026, 12, 24], [2027, 2, 6], [2026, 10, 25], [2026, 11, 14], [2027, 7, 4]]
  const seen = new Map<string, number>()
  // The floor: every pixel of a hallway or of a spot's own way in (the Manager's map has the hallway behind the desk).
  const line = (a: Pt, b: Pt, into: Set<string>) => {
    const n = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])
    for (let i = 0; i <= n; i++) into.add(a[0] + Math.sign(b[0] - a[0]) * i + ',' + (a[1] + Math.sign(b[1] - a[1]) * i))
  }
  const FLOOR = [false, true].map(boss => {
    const px = new Set<string>()
    for (const l of LANES) if (boss || !(l as { boss?: boolean }).boss) line(l.a, l.b, px)
    for (const id of Object.keys(SPOTS) as SpotId[]) {
      const sp: { at: Pt; tail: readonly Pt[] } = SPOTS[id]
      let prev = sp.at
      for (const t of sp.tail) {
        line(prev, t, px)
        prev = t
      }
    }
    return px
  })
  const saw = (k: string) => seen.set(k, (seen.get(k) ?? 0) + 1)

  for (const seed of seeds) {
    const rand = seeded(seed * 7919)
    const pick = <T,>(xs: readonly T[]): T | undefined => (xs.length ? xs[Math.floor(rand() * xs.length)] : undefined)
    setClock({ hour: pick([9, 12, 15, 18, 22])!, date: DATES[seed % DATES.length]! })
    // How hostile this day is: some days are all agents, some all jobs.
    const agentRate = pick([0.002, 0.01, 0.04])!
    const jobRate = pick([0.05, 0.15, 0.4])!
    let now = 1_000_000
    let o: Office = { ...EMPTY, lastActivity: now, moodAt: now }
    let sim = new BigSim()
    sim.opening = seed % 3 === 0
    let calm = new Calm()
    let open: { id: string; tool: string; input: Record<string, unknown>; role: Role }[] = []
    let n = 0, agentN = 0
    // What the checks remember.
    let finishes = new Map<string, number>(), reportedAt = new Map<string, number>(), lastAct = new Map<string, string | undefined>()
    let thoughtTick = -1000, lastBulb = -Infinity, wasReply = false
    let shown = new Set<string>()
    const deskSince = new Map<number, number>()
    const walkSince = new Map<string, number>()
    const reload = () => {
      sim = new BigSim()
      calm = new Calm()
      // (What finished just before the reload is reported again by the new office: it does not know it was.)
      finishes = new Map(ROLES.map(r => [r, 1])); reportedAt = new Map(); lastAct = new Map()
      thoughtTick = -1000; lastBulb = -Infinity; shown = new Set(); deskSince.clear(); walkSince.clear()
      saw('reload')
    }
    const finish = (role: string) => finishes.set(role, (finishes.get(role) ?? 0) + 1)
    const spawn = () => {
      const teammate = rand() < 0.25
      o = addSec(o, { id: 'ag' + agentN, name: 'Explore', task: 'dig ' + agentN, short: 'grep', full: 'Search', status: 'run', startedAt: now, endedAt: null, teammate })
      agentN++
    }
    const startTool = () => {
      const [tool, input0] = pick(TOOLS)!
      const input = tool === 'TodoWrite' ? { todos: ['A', 'B', 'C'].map((content, k) => ({ content, status: k < n % 4 ? 'completed' : 'pending' })) } : input0
      const label = describe(tool, input, '/p')
      if (label.who === 'manager') return
      const id = 't' + n++
      o = startJob(o, { id, role: label.who, short: label.short, full: label.full, startedAt: now, ...(label.brief ? { brief: true } : {}) })
      if (label.brief) finish(label.who)
      open.push({ id, tool, input, role: label.who })
      if (tool === 'Agent') spawn()
    }
    const endTool = () => {
      const j = pick(open)
      if (!j) return
      open = open.filter(x => x !== j)
      const r = rand()
      const label = describe(j.tool, j.input, '/p')
      o = endJob(o, j.id, j.role, { short: label.short, full: label.full, err: r < 0.08, denied: r >= 0.08 && r < 0.12, endedAt: now })
      finish(j.role)
    }

    for (let i = 0; i < TICKS; i++) {
      now += 125
      const r = rand()
      if (rand() < 0.0015) {
        // A long quiet: night.
        if (o.turnActive) o = endTurn(o, 'answer', false, 30_000, now)
        open = []
        o = { ...o, compacting: false, secs: o.secs.map(s => (s.status === 'run' || s.status === 'idle' ? { ...s, status: 'done' as const, endedAt: now } : s)) }
        now += NIGHT_MS + 60_000
        saw('night')
      } else if (rand() < 0.001) {
        // /clear, at any moment (in the middle of a turn too).
        o = { ...EMPTY, secs: o.secs.filter(s => s.status === 'run' || s.status === 'idle'), bg: o.bg, order: o.order, moodAt: now, lastActivity: now }
        open = []
        saw('/clear')
      } else if (rand() < 0.0008) reload()
      else if (!o.turnActive) {
        if (r < 0.02) o = startTurn(o, now)
        else if (r < 0.02 + agentRate / 4) spawn() // a background agent goes on between turns
      } else {
        if (r < jobRate / 2) startTool()
        else if (r < jobRate) endTool()
        else if (r < jobRate + 0.03) {
          if (['think', 'write', 'work'].includes(o.mood)) o = { ...o, mood: pick(['think', 'think', 'write', 'work'] as const)!, moodText: null, moodAt: now, lastActivity: now }
        } else if (r < jobRate + 0.036) o = rand() < 0.6 ? setMood(o, 'permission', now, 'Needs your OK: x') : setMood(o, 'ask', now, 'Which?')
        else if (r < jobRate + 0.05) {
          if (o.mood === 'permission' || o.mood === 'ask') o = setMood(o, 'think', now)
        } else if (r < jobRate + 0.05 + agentRate) {
          // A burst of agents (a workflow starts many at once).
          const k = rand() < 0.2 ? 4 + Math.floor(rand() * 10) : 1
          for (let j = 0; j < k; j++) spawn()
        } else if (r < jobRate + 0.058 + agentRate) o = { ...o, plan: !o.plan }
        else if (r < jobRate + 0.061 + agentRate) o = { ...o, compacting: !o.compacting, lastActivity: now }
        else if (r < jobRate + 0.066 + agentRate) {
          const k = rand()
          o = endTurn(o, k < 0.7 ? 'answer' : k < 0.85 ? 'aborted' : k < 0.93 ? 'error' : 'refusal', k >= 0.7 && k < 0.85, 5000 + Math.floor(rand() * 300_000), now)
          open = []
        }
      }
      // Agents end, fail, wait and wake at any time.
      for (const s of o.secs) {
        const q = rand()
        if (s.status === 'run' && q < 0.01) o = patchSec(o, s.id, { status: q < 0.002 ? 'fail' : endStatus('answer', s.teammate), endedAt: now })
        else if (s.status === 'idle' && q < 0.004) o = patchSec(o, s.id, { status: 'run', endedAt: null })
        else if (s.status === 'done' && q < 0.0005) o = patchSec(o, s.id, { status: 'run', endedAt: null })
      }

      const v = view(o, now, real => calm.step(real, now))
      sim.sync(v)
      sim.step(v)
      const at = (rule: string, ok: boolean, msg: () => string) => check(rule, ok, () => `seed ${seed} tick ${i}: ${msg()}`)
      const life = sim.life
      const actors = [...sim.actors.values()]
      saw('mood ' + v.mood)
      if (v.frozen) saw('frozen')
      if (v.janitor) saw('janitor')
      if (sim.queue > 0) saw('a line at the door')
      if (v.secs.length >= 8) saw('8 or more agents on record at once')

      // po-L6: never two people on one pixel (both arrived, neither leaving), whatever their spots are called.
      const px = new Map<string, string>()
      for (const a of actors) {
        if (a.leaving || a.arrivedAt < 0 || a.delay > 0) continue
        const [x, y] = sim.at(a)
        const k = x + ',' + y
        at('po-L6', !px.has(k), () => `${px.get(k)} and ${a.id} both stand on pixel ${k} (${a.dest})`)
        px.set(k, a.id + ' (' + a.dest + ')')
      }
      // po-L7: never two people headed for one pixel (the door is the line's last place too).
      const goal = new Map<string, string>()
      for (const a of actors) {
        if (a.leaving) continue
        const s = SPOTS[a.dest]
        const k = s.x + ',' + s.feet
        const other = goal.get(k)
        // (After Esc nobody moves for 4 s: the Courier on a parcel walk turns back from the line only when that is over.)
        at('po-L7', other === undefined || (v.frozen && k === '3,21'), () => `${other} and ${a.id} (${a.dest}) both head for pixel ${k}${v.frozen ? ' (frozen)' : ''}, mood ${v.mood}`)
        goal.set(k, a.id + ' (' + a.dest + ')')
      }
      // po-W9: a desk is held only by an agent who is in the office or is still wanted there.
      const leaving = (sim as unknown as { leaving: Set<string> }).leaving
      sim.desks.forEach((id, k) => {
        const away = !!id && !sim.actors.has(`sec:${id}`) && !v.frozen
        if (!away) deskSince.delete(k)
        const since = deskSince.get(k) ?? i
        if (away) deskSince.set(k, since)
        at('po-W9', !away || i - since < 80, () => `desk ${k + 1} is held by ${id} (${v.secs.find(s => s.id === id)?.status ?? 'gone from the record'}), who has not been in the office for 10 s`)
      })
      for (const id of leaving) at('po-W8', sim.desks.includes(id), () => `${id} is marked as giving up a desk but holds none`)
      at('po-W7', new Set(sim.desks.filter(d => d !== null)).size === sim.desks.filter(d => d !== null).length, () => `one agent at two desks: ${JSON.stringify(sim.desks)}`)
      // po-W10: no two agents inside look alike; po-W6: agents sit only at desks 4 and 2; po-L9: nobody from home is inside.
      const looks = new Map<number, string>()
      for (const a of actors) {
        if (!a.id.startsWith('sec:')) continue
        const lk = sim.lookOf(a.id.slice(4))
        at('po-W10', lk !== undefined && !looks.has(lk), () => `${a.id} and ${looks.get(lk!)} share look ${lk}`)
        if (lk !== undefined) looks.set(lk, a.id)
        at('po-W6', a.dest !== 'desk0' && a.dest !== 'desk2', () => `${a.id} goes to ${a.dest}`)
        // po-W11: headed to a desk, they hold it; in line, they hold none.
        const id = a.id.slice(4)
        const k = (DESK_SPOTS as readonly string[]).indexOf(a.dest)
        if (!a.leaving) at('po-W11', k >= 0 ? sim.desks[k] === id : among(WAIT_SPOTS, a.dest) && !sim.desks.includes(id), () => `${a.id} heads to ${a.dest}, desks ${JSON.stringify(sim.desks)}`)
      }
      for (const rm of REMOTE) at('po-L9', !sim.actors.has(rm), () => `${rm} is inside`)
      at('po-W6', sim.seated()[0] == null && sim.seated()[2] == null, () => `desks ${JSON.stringify(sim.seated())}`)
      // po-W12: at most 3 in line, each at a place of their own.
      const inLine = actors.filter(a => !a.leaving && among(WAIT_SPOTS, a.dest))
      at('po-W12', inLine.length <= 3 && new Set(inLine.map(a => a.dest)).size === inLine.length && inLine.every(a => a.id.startsWith('sec:')), () => 'the line: ' + inLine.map(a => a.id + '@' + a.dest))
      // po-W1: a walk is 0..length long and ends; po-W2: at a speed above 0; po-W3: leaving is to the door;
      // po-W5: everyone stands on the floor of their own map.
      for (const id of [...walkSince.keys()]) if (!sim.actors.has(id as never)) walkSince.delete(id)
      for (const a of actors) {
        at('po-W1', SPOTS[a.dest] !== undefined && a.t >= 0 && a.t <= a.length && Number.isFinite(a.length) && (a.arrivedAt < 0 || (a.t === a.length && a.delay === 0)), () => `${a.id} to ${a.dest}, ${a.t} of ${a.length}, arrived ${a.arrivedAt}, waits ${a.delay}`)
        at('po-W2', a.speed > 0 && Number.isFinite(a.speed), () => `${a.id} walks at ${a.speed}`)
        at('po-W3', !a.leaving || a.dest === 'door', () => `${a.id} leaves by ${a.dest}`)
        at('po-W5', FLOOR[a.id === 'manager' ? 1 : 0]!.has(sim.at(a).join(',')), () => `${a.id} stands at ${sim.at(a)}, off the floor (to ${a.dest})`)
        const walking = a.delay > 0 || a.t < a.length
        if (!walking || v.frozen) walkSince.delete(a.id)
        else if (!walkSince.has(a.id)) walkSince.set(a.id, i)
        else at('po-W1', i - walkSince.get(a.id)! <= 400, () => `${a.id} has walked to ${a.dest} for 400 ticks`)
      }
      // po-L29: nobody in view blinks out (shown last tick, now waiting unseen without leaving).
      const nowShown = new Set<string>()
      for (const a of actors) {
        const visible = !sim.unseen(a)
        if (visible) nowShown.add(a.id)
        else at('po-L29', !shown.has(a.id), () => `${a.id} was in view and is now hidden (waiting ${a.delay} ticks to set off to ${a.dest})`)
      }
      shown = nowShown
      // po-L12 (= po-O13): a report starts only when something finished since that worker's last report.
      const reply = v.workers.typist?.note === 'reply'
      if (wasReply && !reply) finish('typist')
      wasReply = reply
      for (const role of ROLES) {
        const kind = life.activity(role) ?? undefined
        if (kind === 'report' && lastAct.get(role) !== 'report') {
          const f = finishes.get(role) ?? 0
          at('po-L12', f > (reportedAt.get(role) ?? 0), () => `${role} reports again, with nothing finished since the last report (${f} finishes)`)
          reportedAt.set(role, f)
          saw('report')
        }
        lastAct.set(role, kind)
      }
      // po-L18: a lightbulb only when the Manager thought within the 16 ticks before.
      if (v.mood === 'think') thoughtTick = sim.tick
      if (life.bulbAt !== lastBulb) {
        lastBulb = life.bulbAt
        at('po-L18', sim.tick - thoughtTick <= 17, () => `a lightbulb at sim tick ${sim.tick}, the Manager last thought ${thoughtTick < 0 ? 'never' : sim.tick - thoughtTick + ' ticks ago'}`)
        saw('lightbulb')
      }
      // po-L1: an act's owner is inside, staying, and headed to its spot; po-L2: a chat has two sides;
      // po-L3: at most two in a huddle; po-O7: a party only on "Done!"; po-W17: dark only with nobody inside.
      for (const [who, act] of life.acts) {
        const me = sim.actors.get(who)
        at('po-L1', !!me && !me.leaving && me.dest === act.spot, () => `${who} has "${act.kind}" at ${act.spot} but ${me ? 'heads to ' + me.dest + (me.leaving ? ' (leaving)' : '') : 'is not inside'}`)
        if (!['chat', 'visit', 'host'].includes(act.kind)) continue
        const mate = act.partner ? life.acts.get(act.partner) : undefined
        at('po-L2', !!mate && mate.partner === who, () => `${who} ${act.kind}s with ${act.partner}, who does not`)
      }
      at('po-L3', ROLES.filter(x => life.activity(x) === 'huddle').length <= 2, () => 'three in a huddle')
      at('po-O7', !v.party || v.mood === 'done', () => `a party while ${v.mood}`)
      at('po-W17', !sim.dark(v) || sim.actors.size === 0, () => 'dark with someone inside')
      // po-O16, po-O19: the list: everyone on one line, never over its rows.
      if (i % 7 === 0) {
        const ls = lines(v, sim.seated(), x => sim.doing(v, x), id => sim.lookOf(id), sim.closing(v))
        for (const [w, rows] of [[64, 40], [40, 12], [30, 4], [28, 1], [20, 2]] as const) {
          const fit = fitRows(ls, w, rows)
          at('po-O19', fit.length <= rows && fit.length >= 1, () => `fitRows(${w}, ${rows}) gave ${fit.length} rows`)
        }
      }
    }
  }
  setClock(TEST_CLOCK)
  return { broken, seen }
}
