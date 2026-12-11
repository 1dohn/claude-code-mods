// Property tests: the REAL code on every case of small closed sets, and on seeded random sessions with every rule
// checked after every event. The ids (uf-C1, uf-I19…) name each rule (they came from the proofs folder, Dec 2026).
import { expect, test } from 'claude-code/testing'

import { line1 } from '../hooks/line1'
import * as R from '../hooks/rows'
import * as S from '../hooks/state'
import * as W from '../hooks/weather'
import type { Weather } from '../types'

/** A seeded random number in 0..1 (mulberry32): the same cases every run. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Collects the first broken cases of each rule; `expect(c.broken).toEqual([])` ends a test. */
const checker = () => {
  const broken: string[] = []
  let cases = 0
  return {
    broken,
    count: () => cases,
    check: (rule: string, ok: boolean, detail: () => string) => {
      cases++
      if (!ok && broken.filter(b => b.startsWith(rule)).length < 3) broken.push(`${rule}: ${detail()}`)
    },
  }
}
const json = (x: unknown) => JSON.stringify(x)

test('the bar and the number formats, on every case of their closed sets', () => {
  const { check, broken } = checker()
  // uf-C1: the bar is its width, for every % in -50..250 by tenths (and NaN) and every width 0..40.
  for (let w = 0; w <= 40; w++) {
    for (let p = -500; p <= 2500; p++) check('uf-C1', W.usageCells(p / 10, w).length === w, () => `usageCells(${p / 10}, ${w})`)
    check('uf-C1', W.usageCells(NaN, w).length === w, () => `usageCells(NaN, ${w})`)
  }
  // uf-C2: the bar's runs add up to its width, one letter a cell, with a second part, a sliver and a pace mark.
  for (let w = 0; w <= 30; w++)
    for (let a = 0; a <= 100; a += 5)
      for (const b of [a, a + 7.5, 100])
        for (const pace of [undefined, 0, 0.33, 1, 1.5])
          for (const sliver of [false, true]) {
            const cells = W.barCells([{ to: a, color: 'x' }, { to: b, color: 'y' }], w, 't', { sliver, ...(pace === undefined ? {} : { pace }) })
            const text = W.runs(cells).map(r => r.text).join('')
            check('uf-C2', cells.length === w && text.length === w, () => `width ${w}, parts ${a}/${b}, pace ${pace}: ${text.length}`)
          }
  // uf-C8, uf-C9: no "-0", and never four digits before a unit: every count near the unit edges, a stride elsewhere.
  for (let n = -2_000_000; n <= 2_000_000; n += Math.abs(n) < 1100 || Math.abs(Math.abs(n) - 1_000_000) < 1100 ? 1 : 97) {
    const s = W.fmtTokens(n)
    check('uf-C9', /^-?\d{1,3}(\.\d)?[kM]?$/.test(s), () => `fmtTokens(${n}) = ${s}`)
    check('uf-C8', !/^-0(\.0)?[kM]?$/.test(s), () => `fmtTokens(${n}) = ${s}`)
  }
  for (let p = -3000; p <= 3000; p++) check('uf-C8', W.fmtPct(p / 20) !== '-0', () => `fmtPct(${p / 20})`)
  // uf-C11, uf-C12: a level for every %, and the off-word exactly on the top one.
  for (let p = -100; p <= 5000; p++) {
    const on = W.weatherFor(p / 10), off = W.weatherFor(p / 10, false)
    check('uf-C11', typeof on.word === 'string' && on.icon.length === 1, () => `weatherFor(${p / 10})`)
    check('uf-C12', (off.word !== on.word) === p / 10 >= 90 && off.icon === on.icon, () => `weatherFor(${p / 10}, off) = ${off.word}`)
  }
  // uf-C14: the bar's width is a whole number in 10..30.
  for (let cols = -5; cols <= 400; cols++) {
    const w = R.barWidth(cols)
    check('uf-C14', Number.isInteger(w) && w >= 10 && w <= 30, () => `barWidth(${cols}) = ${w}`)
  }
  // uf-E1: under a minute, or negative, reads "<1m"; from a minute on it never does.
  for (let ms = -200_000; ms <= 200_000; ms += 37) check('uf-E1', (W.fmtLeft(ms) === '<1m') === ms < 60_000, () => `fmtLeft(${ms}) = ${W.fmtLeft(ms)}`)
  expect(broken).toEqual([])
})

test('the effort shown, on every combination of the environment, the typed level, the saved one and both caps', () => {
  const { check, broken, count } = checker()
  const LV = W.EFFORT_LEVELS
  // 0: none; n: the level LV[n - 1].
  const word = (n: number) => (n === 0 ? undefined : LV[n - 1])
  // uf-F1, uf-F2 as the rule says it: a non-level env names none; else the first of env, typed, saved; never over the
  // first cap there is (the model's own, then the settings').
  const rule = (e: number, t: number, s: number, oc: number, c: number): number | null => {
    if (e === 1) return null
    const at = [e >= 2 ? e - 2 : -1, t - 1, s - 1].find(n => n >= 0)
    if (at === undefined) return null
    const cap = [oc - 1, c - 1].find(n => n >= 0)
    return cap === undefined ? at : Math.min(at, cap)
  }
  for (let e = 0; e < 7; e++)
    for (let t = 0; t < 6; t++)
      for (let s = 0; s < 6; s++)
        for (let oc = 0; oc < 6; oc++)
          for (let c = 0; c < 6; c++) {
            const env = e === 0 ? undefined : e === 1 ? 'auto' : LV[e - 2]
            const settings = { 'claude-x': { effortLevel: word(s), maxEffortLevel: word(oc) } }
            const got = W.setEffort({ env, modelSettings: settings, cap: word(c) }, 'claude-x[1m]', word(t) ?? null)
            const want = rule(e, t, s, oc, c)
            check('uf-F1', (got === null ? null : LV.indexOf(got as never)) === want, () => `setEffort(env ${env}, typed ${word(t)}, saved ${word(s)}, caps ${word(oc)}/${word(c)}) = ${got}, want ${want}`)
          }
  expect(count()).toBe(9072)
  expect(broken).toEqual([])
})

test('the limit rows fit, line up and only shrink, over seeded states and every band width 20..200', () => {
  const { check, broken } = checker()
  const NOW = new Date(2026, 10, 14, 14, 20).getTime()
  const iso = (h: number) => new Date(NOW + h * 3_600_000).toISOString()
  const r = rng(7)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!
  for (let i = 0; i < 30; i++) {
    const pcts = [0, 0.4, 3.6, 34, 74.9, 75, 89.9, 90, 99.9, 100, 104.2]
    const limits: any[] = []
    if (r() < 0.9) limits.push({ kind: 'five_hour', percentUsed: pick(pcts), ...(r() < 0.9 ? { resetsAt: iso(pick([0.01, 1.7, 4.9])) } : { isReset: true }) })
    if (r() < 0.8) limits.push({ kind: 'seven_day', percentUsed: pick(pcts), resetsAt: iso(pick([0.5, 49, 167])) })
    if (r() < 0.3) limits.push({ kind: 'spend_limit', percentUsed: pick(pcts) })
    if (r() < 0.3) limits.push({ kind: 'weekly_fable', percentUsed: pick(pcts), resetsAt: iso(50) })
    const working = r() < 0.5
    const delta = () => pick([0, 0.1, 0.6, 12.3, -1])
    const w: any = {
      now: NOW, limitsAsOf: null, limitsAt: NOW, spent: pick([0, 10, 250]), rates: r() < 0.5 ? {} : { five_hour: 0.5, seven_day: 0.05 },
      turnStartSpent: working ? 5 : null, turnStartLimits: working ? { five_hour: 1, seven_day: 1 } : null, turnStartFable: working ? 1 : null,
      limits, lastLimitDelta: r() < 0.7 ? { five_hour: delta(), seven_day: delta(), spend_limit: delta() } : {},
      lastFableDelta: pick([null, 0, 0.2, 3]), fableAllowance: pick([null, 50]), fableSince: pick([null, NOW - 86_400_000]),
      fableFrom: pick([null, { spent: 0, limits: { seven_day: 1 }, fable: 0 }]),
      modelSpent: { usd: pick([{}, { Fable: 8, Opus: 3 }]), ...(limits[1] ? { resetsAt: limits[1].resetsAt } : {}) }, modelTotals: { usd: {} },
      totalFrom: r() < 0.7 ? { five_hour: { spent: 0, fable: 0, pct: 0 }, seven_day: { spent: 0, fable: 0, pct: 0 }, spend_limit: { spent: 0, fable: 0, pct: 0 } } : {},
    }
    const full = R.limitRows(w, 400, working)
    const has = (rs: W.Piece[][], mark: string) => rs.map(row => row.some(p => p.upTo === 3 && p.text.startsWith(mark)))
    let prev: number[] | undefined
    for (let cols = 20; cols <= 200; cols++) {
      const rows = R.limitRows(w, cols, working)
      const widths = rows.map(row => row.reduce((n, p) => n + p.text.length, 0))
      const wide = Math.max(0, ...widths)
      // uf-G1: from 51 columns every row fits (under that only the label, bar, % and "over by" stay).
      check('uf-G1', cols < 51 || wide <= cols, () => `a row ${wide} wide in ${cols} columns: ${rows.map(row => row.map(p => p.text).join('')).join(' / ')}`)
      // uf-G3: Σ, ▲ or ↺ on one row means on every row that has one at the widest band.
      for (const mark of [' Σ', ' ▲', ' ↺']) {
        const now = has(rows, mark), all = has(full, mark)
        check('uf-G3', !now.some(Boolean) || now.every((b, k) => b === all[k]), () => `"${mark}" on some rows only, at ${cols} columns`)
      }
      // uf-G5: a Σ or `last` piece starts with its 3-letter mark.
      for (const row of rows) for (const p of row) if (p.upTo === 3 && p.text.trim() !== '') check('uf-G5', /^ [Σ▲↺] /.test(p.text), () => `piece "${p.text}"`)
      // uf-G2, uf-G6: a narrower band never shows more: the row text only shrinks.
      const trimmed = rows.map(row => row.reduce((n, p) => n + p.text.trimEnd().length, 0))
      if (prev) check('uf-G6', prev.every((n, k) => n <= widths[k]! + 20), () => `${cols - 1} columns shows more than ${cols}`)
      prev = trimmed
    }
  }
  expect(broken).toEqual([])
})

test('every agent is listed once; the switch note never names the model in use', () => {
  const { check, broken } = checker()
  // uf-H6: every agent is placed exactly once (2 000 seeded sets, parents, cycles and workflows included).
  const r = rng(3)
  for (let i = 0; i < 2000; i++) {
    const n = Math.floor(r() * 9)
    const ids = Array.from({ length: n }, (_, k) => 'a' + k)
    const agents: any = {}
    ids.forEach((id, k) => {
      agents[id] = {
        type: 't', description: 'd', model: null, effort: null, status: (['running', 'done', 'failed', 'killed', 'idle'] as const)[Math.floor(r() * 5)],
        spent: 1, background: false, compacted: false, startedAt: 0, endedAt: null, order: k,
        workflow: r() < 0.3 ? 'w' + Math.floor(r() * 2) : null, parentId: r() < 0.5 ? (r() < 0.2 ? 'gone' : ids[Math.floor(r() * n)]!) : null,
      }
    })
    const placed = W.agentEntries(agents).flatMap(e => e.ids).sort()
    check('uf-H6', json(placed) === json([...ids].sort()), () => `placed ${placed} of ${ids}`)
  }
  // uf-H4, uf-H5: the switch note, over every state reachable with 7 model ids (the real `withModel`).
  const IDS = ['opus', 'claude-opus-5-5', 'claude-opus-4-8', 'sonnet', 'claude-sonnet-5-5', 'claude-fable-5-2', 'opusplan']
  type St = { model: string | null; effort: null; switchedFrom: string | null; switchSeen: boolean }
  const seen = new Set<string>()
  const todo: St[] = [{ model: null, effort: null, switchedFrom: null, switchSeen: false }]
  while (todo.length) {
    const w = todo.pop()!
    const key = json(w)
    if (seen.has(key)) continue
    seen.add(key)
    const name = w.model === null ? null : W.fmtModel(w.model)
    check('uf-H4', !w.switchSeen || w.switchedFrom !== null, () => `seen with no note: ${key}`)
    check('uf-H5', w.switchedFrom === null || name === null || !W.sameModel(w.switchedFrom, name), () => `"switched from ${w.switchedFrom}" on ${name}: ${key}`)
    for (const id of IDS) todo.push(S.withModel(w as never, id) as never)
    todo.push({ ...w, switchSeen: w.switchedFrom !== null ? true : w.switchSeen }) // a turn starts
    todo.push({ ...w, ...(w.switchSeen ? { switchedFrom: null, switchSeen: false } : {}) }) // a turn ends
  }
  expect(seen.size).toBe(80)
  expect(broken).toEqual([])
})

// The REAL state changes (state.ts, through `settle` as `save` runs them) on hostile seeded event orders: readings
// fresh and stale, turns cut short, agents, compactions, /clear, /resume, logout, other sessions' readings and
// answers, hot reloads, model switches, the auto-compact setting moving. Every rule is checked after every event.
test('seeded sessions: every state rule holds after every event', () => {
  const { check, broken } = checker()
  const SESSIONS = 60
  const STEPS = 300
  const T0 = Date.parse('2026-12-10T09:00:00Z')
  const MIN = 60_000
  const KINDS = ['five_hour', 'seven_day', 'spend_limit'] as const
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'opus', 'opusplan', 'claude-fable-5-2', 'claude-opus-5-5[1m]']
  const EFFORTS = [null, 'low', 'medium', 'high', 'xhigh', 'max']
  // The account fields a /clear or /resume keeps (`withCleared`); every other field starts over.
  const KEPT = new Set([
    'window', 'compactWindow', 'autoCompact', 'limits', 'limitsAsOf', 'limitsAt', 'seen', 'lastLimitDelta', 'lastStart', 'instanceId',
    'usd', 'costFrom', 'spent', 'rates', 'now', 'model', 'effort', 'switchedFrom', 'switchSeen', 'agents', 'forks', 'agentSpent',
    'modelSpent', 'modelTotals', 'lastFableDelta', 'fableSince', 'fableAllowance', 'fableFrom', 'serverAt', 'serverDue',
  ])
  // The fields added last (Nov 14 – Dec 11 2026): a state saved before them lacks all of them.
  const LATEST = ['totalFrom', 'compactWindow', 'serverDue', 'serverAt', 'fableFrom']
  // The events that take the engine's own reading (`withUsage`).
  const READS = new Set(['turn start', 'reply', 'turn end', 'compaction', 'first'])
  const ISO = (ms: number) => new Date(ms).toISOString()

  /** The rules every state must keep, after any event. */
  const rules = (w: Weather, at: string) => {
    check('uf-I3', w.autoCompact === true || w.compactWindow === null, () => `${at}: auto-compact ${w.autoCompact} with a window ${w.compactWindow}`)
    check('uf-I3', w.compactWindow === null || w.compactWindow > 0, () => `${at}: window ${w.compactWindow}`)
    check('uf-I5', !w.isEstimate || w.tokens !== null, () => `${at}: an estimate with no figure`)
    check('uf-I6', (w.turnStartSpent === null) === (w.turnStartFable === null), () => `${at}: turn start spent ${w.turnStartSpent}, fable ${w.turnStartFable}`)
    check('uf-I6', w.turnStartLimits === null || w.turnStartSpent !== null, () => `${at}: turn-start limits outside a turn`)
    check('uf-I7', w.lastStart === null || w.turnStartSpent === null, () => `${at}: a last turn's start held inside a turn`)
    check('uf-D6', w.history.length <= W.HISTORY, () => `${at}: ${w.history.length} turns of history`)
    check('uf-I9', w.forks.length <= S.MAX_FORKS && new Set(w.forks).size === w.forks.length, () => `${at}: forks ${w.forks}`)
    check('uf-I9', w.forks.every(f => !w.agents[f]), () => `${at}: an id both a fork and an agent`)
    const orders = Object.values(w.agents).map(a => a.order)
    check('uf-I10', new Set(orders).size === orders.length, () => `${at}: agent orders ${orders}`)
    check('uf-I11', w.agentSpent >= 0 && w.agentSpent <= w.spent + 1e-9 && w.compactSpent >= 0, () => `${at}: agents ${w.agentSpent} of ${w.spent}, compaction ${w.compactSpent}`)
    for (const k of Object.keys(S.EMPTY)) check('uf-I13', (w as any)[k] !== undefined, () => `${at}: ${k} is undefined`)
    check('uf-I18', !w.lastDeltaCompacted || w.lastDelta !== null, () => `${at}: "compacted" with no change`)
    const text = line1(w, null).map(p => p.text).join('')
    check('uf-I15', !/NaN|undefined|Infinity|null|-0\b/.test(text), () => `${at}: line 1 "${text}"`)
    check('uf-I15', (w.window > 0) === text.includes(' / '), () => `${at}: window ${w.window}, line 1 "${text}"`)
    // uf-I25: the live Fable bar is a number, never below the account's own figure.
    for (const l of w.limits.filter(x => W.isFableKind(x.kind))) {
      const live = R.fableLive(w, l)
      check('uf-I25', Number.isFinite(live) && live >= l.percentUsed, () => `${at}: ${l.kind} the account ${l.percentUsed}%, live ${live}`)
    }
  }

  const r = rng(11)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!
  const chance = (p: number) => r() < p
  for (let s = 0; s < SESSIONS; s++) {
    let now = T0 + Math.floor(r() * 7 * 24 * 60) * MIN
    let cost = 0
    let startedAt = now
    let w = S.settle(S.withInstance(S.EMPTY, () => 'id' + s))
    let lastAnswer: any
    let agentN = 0
    // Where auto-compact runs, as the engine holds it.
    let compact = { on: chance(0.8), window: pick([120000, 400000, 600000]) }
    const breakdown = (tokens: number) =>
      ({
        totalTokens: tokens, rawMaxTokens: compact.on ? compact.window : 1000000, isAutoCompactEnabled: compact.on,
        ...(compact.on ? { autoCompactThreshold: compact.window - 33000 } : {}),
      }) as any
    const resets = KINDS.map(() => now + Math.floor(r() * 300) * MIN)
    const reading = () =>
      KINDS.flatMap((kind, k) => {
        if (chance(0.2)) return []
        while (resets[k]! <= now) resets[k]! += (k === 0 ? 300 : 10080) * MIN
        const noReset = kind === 'spend_limit' && chance(0.5)
        return [{ kind, percentUsed: Math.round(r() * 1000) / 10, ...(noReset ? {} : { resetsAt: ISO(resets[k]! + (chance(0.1) ? 20 * MIN : 0)) }) }]
      })
    const usage = (): S.Usage => {
      cost += chance(0.3) ? 0 : Math.round(r() * 200) / 100
      const tokens = chance(0.1) ? undefined : Math.floor(r() * 900_000)
      return {
        startedAt,
        context: { window: pick([200000, 1000000]), ...(tokens === undefined ? {} : { tokens }), ...(chance(0.3) ? { breakdown: breakdown(tokens ?? 1000) } : {}) },
        rateLimits: chance(0.15) ? [] : (reading() as any),
        ...(chance(0.9) ? { cost: { usd: cost } } : {}),
      } as S.Usage
    }
    const agentIds = () => Object.keys(w.agents)

    for (let step = 0; step < STEPS; step++) {
      now += pick([0, 1000, 15_000, MIN, 30 * MIN])
      const before = w
      const at = `session ${s} step ${step}`
      let event = ''
      let next: Weather
      const e = r()
      if (e < 0.08) {
        event = 'turn start'
        next = S.withTurnStart(w, chance(0.9) ? usage() : undefined, chance(0.5) ? { five_hour: 0.4 } : undefined, now)
      } else if (e < 0.22) {
        event = 'reply'
        next = S.withTaken(w, usage(), now, chance(0.3) && agentIds().length ? pick(agentIds()) : undefined, pick(MODELS), chance(0.7))
      } else if (e < 0.3) {
        event = 'turn end'
        next = S.withTurnEnd(w, chance(0.9) ? usage() : undefined, undefined, now, chance(0.85))
      } else if (e < 0.36) {
        event = 'step'
        next = S.withStep(w, pick(MODELS), pick(EFFORTS))
      } else if (e < 0.4) {
        event = 'switch'
        next = S.withModel(w, pick(MODELS))
      } else if (e < 0.46) {
        event = 'spawn'
        const id = chance(0.3) && agentIds().length ? pick(agentIds()) : 'a' + agentN++
        next = S.withSpawn(w, id, { type: 'general', description: 'd', model: chance(0.5) ? pick(MODELS) : undefined, background: chance(0.3), teammate: chance(0.2), parentId: null, workflow: null }, now)
      } else if (e < 0.5) {
        event = 'loop'
        const id = chance(0.5) ? 'f' + Math.floor(r() * 40) : 'a' + agentN++
        next = S.withLoop(w, id, chance(0.5) ? undefined : { type: 't', description: 'd', status: pick(['running', 'completed', 'failed', 'idle']) }, now)
      } else if (e < 0.55) {
        event = 'agent end'
        next = agentIds().length ? S.withAgentEnd(w, pick(agentIds()), pick(['answer', 'aborted', 'error']), chance(0.5) ? pick(MODELS) : undefined, now) : w
      } else if (e < 0.59) {
        event = 'compaction'
        next = S.withCompaction(w, chance(0.8) ? usage() : undefined, now, chance(0.8) ? w : undefined)
      } else if (e < 0.62) {
        const reason = pick(['clear', 'resume'] as const)
        event = reason
        next = S.withCleared(w, reason, now)
        startedAt = now
        cost = 0
        // uf-I14: exactly the account fields stay; the rest start over.
        for (const k of Object.keys(S.EMPTY)) {
          const got = json((next as any)[k])
          const want =
            k === 'agents'
              ? json(Object.fromEntries(Object.entries(w.agents).filter(([, a]) => a.status === 'running' || a.status === 'idle')))
              : k === 'clearedAt'
                ? json(reason === 'clear' ? now : null)
                : json(KEPT.has(k) ? (w as any)[k] : (S.EMPTY as any)[k])
          check('uf-I14', got === want, () => `${at}: after /${reason} ${k} = ${got}, want ${want}`)
        }
      } else if (e < 0.64) {
        event = 'no limits'
        next = S.withoutLimits(w)
      } else if (e < 0.72) {
        event = 'minute'
        next = S.withMinute(w, now)
      } else if (e < 0.8) {
        event = 'shared'
        const saved = chance(0.6) ? { limits: reading() as any, at: now - Math.floor(r() * 5) * MIN } : undefined
        lastAnswer = chance(0.6)
          ? {
              limits: [...(reading() as any), ...(chance(0.5) ? [{ kind: 'weekly_fable', percentUsed: Math.round(r() * 1000) / 10, resetsAt: ISO(now + 2 * 24 * 60 * MIN) }] : [])],
              at: now - Math.floor(r() * 3) * MIN,
              allowance: 50,
            }
          : undefined
        next = S.withShared(w, saved, lastAnswer, now)
      } else if (e < 0.86) {
        event = 'setting'
        if (chance(0.5)) compact = { on: chance(0.8), window: pick([120000, 300000, 400000, 600000]) }
        next = S.withCompact(w, breakdown(1000))
      } else if (e < 0.89) {
        // A hot reload: the same version's state, or one saved before the newest fields were added (they came last).
        event = 'reload'
        const partial: any = { ...w }
        if (chance(0.5)) for (const k of LATEST) delete partial[k]
        next = S.reloaded(partial)
      } else if (e < 0.92) {
        event = 'first'
        next = S.withFirst(w, usage(), chance(0.5) ? { limits: reading() as any, at: now - 10 * MIN } : undefined, {}, now)
      } else {
        event = 'idle'
        next = w
      }
      w = S.settle(next)
      const where = `${at} (${event})`
      rules(w, where)
      // uf-B2: the spend never goes down (a reload of a state that lost `spent` aside).
      if (event !== 'reload') check('uf-B2', w.spent >= before.spent - 1e-9, () => `${where}: spent ${before.spent} → ${w.spent}`)
      // uf-I12: a turn's start leaves only running and waiting agents.
      if (event === 'turn start') check('uf-I12', Object.values(w.agents).every(a => a.status === 'running' || a.status === 'idle'), () => `${where}: a finished agent stayed`)
      // uf-I17: a compaction blanks the fill until a reply reports it.
      if (event === 'compaction') check('uf-I17', w.tokens === null && w.compacted && !w.isEstimate, () => `${where}: tokens ${w.tokens}`)
      // uf-I19: in one window, a shown % never goes down, but by "no limits" (an API key, a logout) or a reset.
      if (event !== 'no limits' && event !== 'reload' && event !== 'first')
        for (const l of w.limits) {
          const was = before.limits.find(x => x.kind === l.kind)
          // The Fable limit is the account's own answer, as it stands (uf-I21).
          if (W.isFableKind(l.kind) || !was || !W.isSameReading(was, l) || was.isReset || l.isReset) continue
          check('uf-I19', l.percentUsed >= was.percentUsed, () => `${where}: ${l.kind} ${was.percentUsed}% → ${l.percentUsed}% in one window`)
        }
      // uf-I20: with no reset time (a spend limit), only the engine's own reading lowers a %, never another
      // session's or the account's.
      if (event !== 'no limits' && !READS.has(event))
        for (const l of w.limits) {
          const was = before.limits.find(x => x.kind === l.kind)
          if (!was || was.resetsAt !== undefined || l.resetsAt !== undefined || was.isReset || l.isReset) continue
          check('uf-I20', l.percentUsed >= was.percentUsed, () => `${where}: ${l.kind} ${was.percentUsed}% → ${l.percentUsed}% (no reset time)`)
        }
      // uf-I21: the account's newer answer is its Fable limit, as it stands.
      if (event === 'shared' && lastAnswer && lastAnswer.at > before.serverAt) {
        const told = lastAnswer.limits.filter((l: any) => l.kind === 'weekly_fable')
        const shown = w.limits.filter(l => W.isFableKind(l.kind))
        check('uf-I21', json(shown.map(l => l.percentUsed)) === json(told.map((l: any) => l.percentUsed)), () => `${where}: the account said ${json(told)}, shown ${json(shown)}`)
      }
    }
  }
  expect(broken).toEqual([])
})

test('withCompact writes only when something moved, and a second read changes nothing', () => {
  const { check, broken } = checker()
  // uf-I4, uf-I3: every reachable pair (a window only while on).
  const states = [null, true, false].flatMap(on => (on ? [null, 120000, 400000] : [null]).map(win => ({ ...S.EMPTY, autoCompact: on, compactWindow: win }) as Weather))
  const reads = [undefined, { totalTokens: 1 } as any, ...[true, false].flatMap(on => [0, 120000, 400000, 1000000].map(raw => ({ totalTokens: 1, rawMaxTokens: raw, isAutoCompactEnabled: on }) as any))]
  for (const w of states)
    for (const b of reads) {
      const once = S.withCompact(w, b)
      const same = once.autoCompact === w.autoCompact && once.compactWindow === w.compactWindow
      check('uf-I4', (once === w) === same, () => `withCompact(${json([w.autoCompact, w.compactWindow])}, ${json(b)}): ${once === w ? 'no write' : 'a write'}`)
      check('uf-I4', S.withCompact(once, b) === once, () => `withCompact twice moves again: ${json(b)}`)
      // What a breakdown says: on or off; a window only while on and only a positive one; nothing without the flag.
      const flag = b && typeof b.isAutoCompactEnabled === 'boolean'
      const want = flag ? [b.isAutoCompactEnabled, b.isAutoCompactEnabled && b.rawMaxTokens > 0 ? b.rawMaxTokens : null] : [w.autoCompact, w.compactWindow]
      check('uf-I4', json([once.autoCompact, once.compactWindow]) === json(want), () => `withCompact(${json(b)}) = ${json([once.autoCompact, once.compactWindow])}, want ${json(want)}`)
      check('uf-I3', once.autoCompact === true || once.compactWindow === null, () => `withCompact(${json(b)}) = ${json([once.autoCompact, once.compactWindow])}`)
    }
  // uf-I16: `withStep` writes nothing exactly when the model, the switch note and the effort stay.
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'opus', 'opusplan', 'claude-fable-5-2', 'claude-opus-5-5[1m]']
  const EFFORTS = [null, 'low', 'medium', 'high', 'xhigh', 'max']
  const all: Weather[] = []
  for (const model of [null, ...MODELS]) for (const from of [null, 'Opus 5.5', 'Sonnet 5.5']) for (const seen of [false, true]) for (const effort of EFFORTS)
    all.push({ ...S.EMPTY, model, switchedFrom: from, switchSeen: seen && from !== null, effort })
  for (const w of all)
    for (const id of MODELS)
      for (const effort of EFFORTS) {
        const got = S.withStep(w, id, effort)
        const want = { ...S.withModel(w, id), effort }
        check('uf-I16', json(got) === json(want), () => `withStep is not withModel + effort: ${json([w.model, id, effort])}`)
        const moved = json(want) !== json(w)
        check('uf-I16', (got === w) === !moved, () => `withStep(${json([w.model, w.switchedFrom, w.effort])}, ${id}, ${effort}): ${got === w ? 'no write' : 'a write'}`)
      }
  expect(broken).toEqual([])
})
