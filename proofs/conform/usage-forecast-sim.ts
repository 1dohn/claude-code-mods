// usage-forecast: the REAL state changes (hooks/state.ts, through `settle` as `save` runs them) on hostile seeded
// event orders: readings fresh and stale, turns cut short, agents, compactions, /clear, /resume, logout, other
// sessions' readings and answers, hot reloads, model switches, the auto-compact setting moving. Every rule is
// checked after every event. A search, not a proof. Run by proofs/run.sh; `node .cache/usage-forecast-sim.cjs 3000`
// runs 3 000 sessions (the default is 400).
import * as S from '../../usage-forecast/hooks/state'
import { line1 } from '../../usage-forecast/hooks/line1'
import { fableLive } from '../../usage-forecast/hooks/rows'
import * as W from '../../usage-forecast/hooks/weather'
import type { Weather } from '../../usage-forecast/types'
import { check, done, knownBroken, rng } from './lib'
declare const process: any

const SESSIONS = Number(process.argv[2] ?? 400)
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
const json = (x: unknown) => JSON.stringify(x)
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
    const live = fableLive(w, l)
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
  let inTurn = false
  let lastAnswer: any
  let agentN = 0
  // Where auto-compact runs, as the engine holds it.
  let compact = { on: chance(0.8), window: pick([120000, 400000, 600000]) }
  const breakdown = (tokens: number) => ({
    totalTokens: tokens, rawMaxTokens: compact.on ? compact.window : 1000000, isAutoCompactEnabled: compact.on,
    ...(compact.on ? { autoCompactThreshold: compact.window - 33000 } : {}),
  }) as any
  const resets = KINDS.map(() => now + Math.floor(r() * 300) * MIN)
  const reading = () => KINDS.flatMap((kind, k) => {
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
    }
  }
  const agentIds = () => Object.keys(w.agents)

  for (let step = 0; step < STEPS; step++) {
    now += pick([0, 1000, 15_000, MIN, 30 * MIN])
    const before = w
    const at = `session ${s} step ${step}`
    let event = ''
    let next: Weather
    const e = r()
    if (e < 0.08) { event = 'turn start'; next = S.withTurnStart(w, chance(0.9) ? usage() : undefined, chance(0.5) ? { five_hour: 0.4 } : undefined, now); inTurn = true }
    else if (e < 0.22) { event = 'reply'; next = S.withTaken(w, usage(), now, chance(0.3) && agentIds().length ? pick(agentIds()) : undefined, pick(MODELS), chance(0.7)) }
    else if (e < 0.3) { event = 'turn end'; next = S.withTurnEnd(w, chance(0.9) ? usage() : undefined, undefined, now, chance(0.85)); inTurn = false }
    else if (e < 0.36) { event = 'step'; next = S.withStep(w, pick(MODELS), pick(EFFORTS)) }
    else if (e < 0.40) { event = 'switch'; next = S.withModel(w, pick(MODELS)) }
    else if (e < 0.46) {
      event = 'spawn'
      const id = chance(0.3) && agentIds().length ? pick(agentIds()) : 'a' + agentN++
      next = S.withSpawn(w, id, { type: 'general', description: 'd', model: chance(0.5) ? pick(MODELS) : undefined, background: chance(0.3), teammate: chance(0.2), parentId: null, workflow: null }, now)
    }
    else if (e < 0.50) { event = 'loop'; const id = chance(0.5) ? 'f' + Math.floor(r() * 40) : 'a' + agentN++; next = S.withLoop(w, id, chance(0.5) ? undefined : { type: 't', description: 'd', status: pick(['running', 'completed', 'failed', 'idle']) }, now) }
    else if (e < 0.55) { event = 'agent end'; next = agentIds().length ? S.withAgentEnd(w, pick(agentIds()), pick(['answer', 'aborted', 'error']), chance(0.5) ? pick(MODELS) : undefined, now) : w }
    else if (e < 0.59) { event = 'compaction'; next = S.withCompaction(w, chance(0.8) ? usage() : undefined, now, chance(0.8) ? w : undefined) }
    else if (e < 0.62) {
      const reason = pick(['clear', 'resume'] as const)
      event = reason
      next = S.withCleared(w, reason, now)
      startedAt = now
      cost = 0
      // uf-I14: exactly the account fields stay; the rest start over.
      for (const k of Object.keys(S.EMPTY)) {
        const kept = KEPT.has(k), got = json((next as any)[k])
        const want = k === 'agents' ? json(Object.fromEntries(Object.entries(w.agents).filter(([, a]) => a.status === 'running' || a.status === 'idle')))
          : k === 'clearedAt' ? json(reason === 'clear' ? now : null) : json(kept ? (w as any)[k] : (S.EMPTY as any)[k])
        check('uf-I14', got === want, () => `${at}: after /${reason} ${k} = ${got}, want ${want}`)
      }
      inTurn = false
    }
    else if (e < 0.64) { event = 'no limits'; next = S.withoutLimits(w) }
    else if (e < 0.72) { event = 'minute'; next = S.withMinute(w, now) }
    else if (e < 0.80) {
      event = 'shared'
      const saved = chance(0.6) ? { limits: reading() as any, at: now - Math.floor(r() * 5) * MIN } : undefined
      const answer = (lastAnswer = chance(0.6) ? { limits: [...(reading() as any), ...(chance(0.5) ? [{ kind: 'weekly_fable', percentUsed: Math.round(r() * 1000) / 10, resetsAt: ISO(now + 2 * 24 * 60 * MIN) }] : [])], at: now - Math.floor(r() * 3) * MIN, allowance: 50 } : undefined)
      next = S.withShared(w, saved, answer, now)
    }
    else if (e < 0.86) { event = 'setting'; if (chance(0.5)) compact = { on: chance(0.8), window: pick([120000, 300000, 400000, 600000]) }; next = S.withCompact(w, breakdown(1000)) }
    else if (e < 0.89) {
      // A hot reload: the same version's state, or one saved before the newest fields were added (they came last).
      event = 'reload'
      const partial: any = { ...w }
      if (chance(0.5)) for (const k of LATEST) delete partial[k]
      next = S.reloaded(partial)
    }
    else if (e < 0.92) { event = 'first'; next = S.withFirst(w, usage(), chance(0.5) ? { limits: reading() as any, at: now - 10 * MIN } : undefined, {}, now) }
    else { event = 'idle'; next = w }
    w = S.settle(next)
    const where = `${at} (${event})`
    rules(w, where)
    // uf-B2 on the real reducers: the spend never goes down (a reload of a state that lost `spent` aside).
    if (event !== 'reload') check('uf-B2', w.spent >= before.spent - 1e-9, () => `${where}: spent ${before.spent} → ${w.spent}`)
    // uf-I12: a turn's start leaves only running and waiting agents.
    if (event === 'turn start') check('uf-I12', Object.values(w.agents).every(a => a.status === 'running' || a.status === 'idle'), () => `${where}: a finished agent stayed`)
    // uf-I17: a compaction blanks the fill until a reply reports it.
    if (event === 'compaction') check('uf-I17', w.tokens === null && w.compacted && !w.isEstimate, () => `${where}: tokens ${w.tokens}`)
    // uf-I19: in one window (both readings name a reset time, the same one), a shown % never goes down, but by
    // "no limits" (an API key, a logout) or a window that reset.
    if (event !== 'no limits' && event !== 'reload' && event !== 'first')
      for (const l of w.limits) {
        const was = before.limits.find(x => x.kind === l.kind)
        // The Fable limit is the account's own answer, as it stands (uf-I21).
        if (W.isFableKind(l.kind) || !was || !W.isSameReading(was, l) || was.isReset || l.isReset) continue
        check('uf-I19', l.percentUsed >= was.percentUsed, () => `${where}: ${l.kind} ${was.percentUsed}% → ${l.percentUsed}% in one window`)
      }
    // uf-I20: with no reset time (a spend limit), a drop may be a reset: only the engine's own reading lowers a %,
    // never another session's or the account's.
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
    void inTurn
  }
}

// uf-I4: `withCompact` writes nothing when nothing moved, and a second read changes nothing (every case of a closed set).
{
  // Every reachable pair (uf-I3: a window only while on).
  const states = [null, true, false].flatMap(on => (on ? [null, 120000, 400000] : [null]).map(win => ({ ...S.EMPTY, autoCompact: on, compactWindow: win }) as Weather))
  const reads = [undefined, { totalTokens: 1 } as any, ...[true, false].flatMap(on => [0, 120000, 400000, 1000000].map(raw => ({ totalTokens: 1, rawMaxTokens: raw, isAutoCompactEnabled: on }) as any))]
  for (const w of states)
    for (const b of reads) {
      const once = S.withCompact(w, b)
      const same = once.autoCompact === w.autoCompact && once.compactWindow === w.compactWindow
      check('uf-I4', (once === w) === same, () => `withCompact(${json([w.autoCompact, w.compactWindow])}, ${json(b)}): ${once === w ? 'no write' : 'a write'}, ${same ? 'nothing moved' : 'moved'}`)
      check('uf-I4', S.withCompact(once, b) === once, () => `withCompact twice moves again: ${json(b)}`)
      // The Lean model (`withCompact`, `compactOf` in lean/Proofs/UsageForecast.lean) gives the same fields.
      const flag = b && typeof b.isAutoCompactEnabled === 'boolean'
      const model = flag ? [b.isAutoCompactEnabled, b.isAutoCompactEnabled && b.rawMaxTokens > 0 ? b.rawMaxTokens : null] : [w.autoCompact, w.compactWindow]
      check('uf-I4', json([once.autoCompact, once.compactWindow]) === json(model), () => `withCompact(${json(b)}) = ${json([once.autoCompact, once.compactWindow])}, the model says ${json(model)}`)
      check('uf-I3', once.autoCompact === true || once.compactWindow === null, () => `withCompact(${json(b)}) = ${json([once.autoCompact, once.compactWindow])}`)
    }
}

// uf-I16: `withStep` writes nothing exactly when the model, the switch note and the effort stay (every case of a closed set).
{
  const states: Weather[] = []
  for (const model of [null, ...MODELS]) for (const from of [null, 'Opus 5.5', 'Sonnet 5.5']) for (const seen of [false, true]) for (const effort of EFFORTS)
    states.push({ ...S.EMPTY, model, switchedFrom: from, switchSeen: seen && from !== null, effort })
  for (const w of states)
    for (const id of MODELS)
      for (const effort of EFFORTS) {
        const got = S.withStep(w, id, effort)
        const want = { ...S.withModel(w, id), effort }
        check('uf-I16', json(got) === json(want), () => `withStep is not withModel + effort: ${json([w.model, id, effort])}`)
        const moved = json(want) !== json(w)
        check('uf-I16', (got === w) === !moved, () => `withStep(${json([w.model, w.switchedFrom, w.effort])}, ${id}, ${effort}): ${got === w ? 'no write' : 'a write'}, ${moved ? 'moved' : 'nothing moved'}`)
      }
}

done()
