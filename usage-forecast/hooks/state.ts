// The band's state and every change to it, pure: register.tsx reads the engine and the store, then hands what it
// read to one of these. Tests run them directly (tests/property.test.ts: seeded sessions, every rule after every event).

import type { SessionContextBreakdown, SessionContextUsage, SessionCost, SessionRateLimit } from 'claude-code'

import type { Agent, Limit, TurnStart, Weather } from '../types'
import { fableUsdSince, rebaseTotals } from './rows'
import {
  addSpend,
  bookModel,
  endStatus,
  FABLE,
  FABLE_KIND,
  fableTurn,
  familyOf,
  fmtModel,
  isAlias,
  isFableKind,
  isSameReading,
  mergeLimits,
  parentOf,
  pushHistory,
  reviveLimits,
  sameModel,
  statusOf,
  turnDelta,
} from './weather'

export const EMPTY: Weather = {
  tokens: null,
  window: 0,
  compactWindow: null,
  autoCompact: null,
  isEstimate: false,
  history: [],
  lastDelta: null,
  lastDeltaCompacted: false,
  turnStartTokens: null,
  compacted: false,
  limits: [],
  limitsAsOf: null,
  limitsAt: 0,
  seen: '',
  turnStartLimits: null,
  lastLimitDelta: {},
  lastStart: null,
  instanceId: '',
  usd: null,
  costFrom: null,
  spent: 0,
  turnStartSpent: null,
  rates: {},
  now: 0,
  model: null,
  effort: null,
  switchedFrom: null,
  switchSeen: false,
  agents: {},
  forks: [],
  agentSpent: 0,
  compactSpent: 0,
  lastCompactSpent: null,
  clearedAt: null,
  modelSpent: { usd: {} },
  modelTotals: { usd: {} },
  turnStartFable: null,
  lastFableDelta: null,
  fableSince: null,
  fableAllowance: null,
  fableFrom: null,
  serverAt: 0,
  serverDue: false,
  totalFrom: {},
}

// The account has no limits (any more): nothing to show or compare against.
export const NO_LIMITS = {
  limits: [],
  limitsAsOf: null,
  limitsAt: 0,
  seen: '',
  turnStartLimits: null,
  lastLimitDelta: {},
  lastStart: null,
  modelSpent: { usd: {} },
  modelTotals: { usd: {} },
  turnStartFable: null,
  lastFableDelta: null,
  fableSince: null,
  fableAllowance: null,
  fableFrom: null,
  serverAt: 0,
  serverDue: false,
  totalFrom: {},
} satisfies Partial<Weather>

// Engine forks seen (compaction, memory), kept so each is looked up once.
export const MAX_FORKS = 32

// The newest reading any session took (`at`: when it was read), as shared in the store.
export type Saved = { limits: Limit[]; at: number }
// The account's own usage answer, as the last session to ask got it.
export type Server = { at: number; limits: Limit[]; allowance?: number }
// `startedAt` tells a new cost ledger (a /clear, a resume) from a stale reading.
export type Usage = { startedAt?: number; context: SessionContextUsage; rateLimits: SessionRateLimit[]; cost?: SessionCost }
// Where auto-compact runs, as one breakdown tells it.
export type Compact = Pick<Weather, 'compactWindow' | 'autoCompact'>

/** Every change goes through here: the session totals' starts keep up with the readings (`rebaseTotals`). */
export const settle = (w: Weather): Weather => rebaseTotals(w)

/** A hot reload over state saved by an older version: its new fields start empty. */
export const reloaded = (w: Weather): Weather => ({ ...EMPTY, ...w })

// The id this session's spend is saved under. No session.start follows a
// /clear, so a turn makes one too when the state has none.
export const withInstance = (w: Weather, newId: () => string = () => crypto.randomUUID()): Weather =>
  w.instanceId ? w : { ...w, instanceId: newId() }

/** Where auto-compact runs, from a /context breakdown; nothing when the breakdown is missing. */
export const compactOf = (b: SessionContextBreakdown | undefined): Compact | {} =>
  b && typeof b.isAutoCompactEnabled === 'boolean'
    ? {
        autoCompact: b.isAutoCompactEnabled,
        compactWindow: b.isAutoCompactEnabled && b.rawMaxTokens > 0 ? b.rawMaxTokens : null,
      }
    : {}

/** Where auto-compact runs now, from a breakdown; the same state (no write, nothing drawn again) when nothing moved. */
export const withCompact = (w: Weather, b: SessionContextBreakdown | undefined): Weather => {
  const found = compactOf(b)
  if (!('autoCompact' in found)) return w
  return w.compactWindow === found.compactWindow && w.autoCompact === found.autoCompact
    ? w
    : { ...w, ...found }
}

export const copyLimits = (limits: readonly SessionRateLimit[]): Limit[] =>
  limits.map(({ kind, percentUsed, resetsAt }) => (resetsAt === undefined ? { kind, percentUsed } : { kind, percentUsed, resetsAt }))

/**
 * A new reading. What it added is booked to the family of `modelId` (the
 * model that answered; the main loop's by default), in the parent limit's
 * window; with no parent (an API key) nothing is booked. `fresh`: taken right
 * after a reply, so its limits are the newest there are.
 */
export const withUsage = (w: Weather, usage: Usage, now: number, modelId?: string | null, fresh = false): Weather => {
  const next = readUsage(w, usage, now, fresh)
  const parent = parentOf(next.limits)
  if (!parent) return next
  const family = familyOf(modelId ?? w.model)
  return { ...next, modelSpent: bookModel(w.modelSpent ?? EMPTY.modelSpent, family, next.spent - w.spent, parent.resetsAt) }
}

export const readUsage = (w: Weather, usage: Usage, now: number, fresh: boolean): Weather => {
  const raw = copyLimits(usage.rateLimits)
  const seen = raw.length > 0 ? JSON.stringify(raw) : w.seen
  // The engine repeats its last reading until a reply brings another. A repeat says nothing new,
  // and what is held may be newer: another session's reading, or the account's own answer.
  const isNew = raw.length > 0 && (fresh || seen !== w.seen)
  let limits = w.limits
  if (isNew) {
    const live = raw.map(l => {
      const held = w.limits.find(x => x.kind === l.kind)
      if (!held || !isSameReading(held, l) || held.percentUsed <= l.percentUsed) return l
      // Lower in the same window: the higher stands. A % only grows until its window resets, and the engine's
      // reading is from when the reply began: what is held (another session's, the account's own answer) is newer.
      return { ...l, percentUsed: held.percentUsed }
    })
    // The Fable limit comes from the account's usage answer (askServer), never in a reading: kept.
    limits = [...live, ...w.limits.filter(l => isFableKind(l.kind) && !live.some(x => x.kind === l.kind))]
  }
  const ledger = usage.cost ? addSpend(w, usage.cost.usd, usage.startedAt, w.clearedAt) : undefined
  return {
    ...w,
    ...ledger,
    // A /clear's mark is spent once its ledger's first reading is in.
    clearedAt: ledger && ledger.costFrom !== w.costFrom ? null : w.clearedAt,
    window: usage.context.window || w.window,
    // No figure yet keeps what we had: the start estimate, or null after a compaction.
    tokens: usage.context.tokens ?? w.tokens,
    isEstimate: usage.context.tokens === undefined && w.isEstimate,
    // A reading stays put after its window resets: fresh again.
    limits: reviveLimits(limits, now),
    limitsAsOf: isNew ? null : w.limitsAsOf,
    // The first reading a session ever sees may be an old one: its age is not known.
    limitsAt: isNew && (fresh || w.seen !== '') ? now : w.limitsAt,
    seen,
    now,
  }
}

/** The limits rates are learned from and other sessions are told: not the account's Fable figure, not a window that reset. */
export const sharable = (limits: readonly Limit[]): Limit[] => limits.filter(l => l.kind !== FABLE_KIND && !l.isReset)

/** Another session's newer reading, where it says more than this one holds. */
export const withReading = (w: Weather, saved: Saved, now: number): Weather => {
  const limits = mergeLimits(w.limits, reviveLimits(sharable(saved.limits), now), now)
  // `now` too: a session whose own reads all failed has no other clock reading for the time left.
  // (The reading's time moves only with a reading taken: an older or lower one says nothing about ours.)
  const took = limits !== w.limits
  return { ...w, limits: took ? [...limits] : w.limits, limitsAt: took ? Math.max(w.limitsAt, saved.at) : w.limitsAt, now: Math.max(w.now, now) }
}

/**
 * The account's own answer: its Fable limit beside the others (or none, when
 * it lists none), and its Session and Week where they say more than the last
 * reply did (a reply's reading is taken before that reply is billed).
 */
export const withAnswer = (w: Weather, answer: Server, now: number): Weather => {
  const own = w.limits.filter(l => l.kind !== FABLE_KIND)
  const merged = mergeLimits(own, reviveLimits(sharable(answer.limits), now), now)
  const fable = reviveLimits(answer.limits.filter(l => l.kind === FABLE_KIND), now)
  const parent = parentOf(merged)
  const next: Weather = {
    ...w,
    limits: [...merged, ...fable],
    limitsAt: merged === own ? w.limitsAt : Math.max(w.limitsAt, answer.at),
    fableAllowance: answer.allowance ?? null,
    // The account's Fable figure holds what was spent until now: the bar's live part counts from here.
    fableFrom:
      fable.length === 0
        ? null
        : { spent: w.spent, limits: parent ? { [parent.kind]: parent.percentUsed } : null, fable: w.modelSpent?.usd[FABLE] ?? 0 },
    serverAt: Math.max(w.serverAt, answer.at),
    now: Math.max(w.now, now),
  }
  // Between turns, the last turn's figures follow the truer reading.
  return merged !== own && next.turnStartSpent === null && next.lastStart ? withLast(next, next.lastStart) : next
}

/** What the other sessions read, or the account told, when newer than what is held. */
export const withShared = (w: Weather, saved: Saved | undefined, answer: Server | undefined, now: number): Weather => {
  const next = saved && saved.at > w.limitsAt ? withReading(w, saved, now) : w
  return answer && answer.at > next.serverAt ? withAnswer(next, answer, now) : next
}

/**
 * The figures of the turn that began at `start`, as they stand now: each
 * limit's change (this session's share where a rate is known) and Fable's
 * part of the parent's. With no baseline and no rate, the last figures stay.
 * Not the Fable limit's own: it is read between turns, never within one.
 */
export const withLast = (w: Weather, start: TurnStart): Weather => {
  const spent = start.spent === null ? null : w.spent - start.spent
  const deltas = Object.fromEntries(
    w.limits.flatMap(l => {
      if (isFableKind(l.kind)) return []
      const d = turnDelta(l.percentUsed, start.limits?.[l.kind], spent, w.rates[l.kind])
      return d === undefined ? [] : [[l.kind, d]]
    }),
  )
  const parent = parentOf(w.limits)
  const parentDelta = parent && turnDelta(parent.percentUsed, start.limits?.[parent.kind], spent, w.rates[parent.kind])
  const fableDelta = parent && fableTurn(fableUsdSince(w, start.fable), spent ?? 0, parentDelta, w.rates[parent.kind])
  return {
    ...w,
    lastLimitDelta: Object.keys(deltas).length > 0 ? deltas : w.lastLimitDelta,
    lastFableDelta: fableDelta ?? w.lastFableDelta,
  }
}

/**
 * The main loop now runs `id`. A real change (not an alias gaining its
 * version) notes the model before it, kept from a switch no turn has run
 * on yet; switching back to that one drops the note.
 */
export const withModel = (w: Weather, id: string): Weather => {
  const next = fmtModel(id)
  if (next === null) return w
  const prev = w.model === null ? null : fmtModel(w.model)
  // An alias resolving ("opusplan" → "Opus 5.5") is no switch.
  if (prev === null || (isAlias(prev) && !isAlias(next))) {
    // The alias turned out to be the model switched from: no switch after all.
    const isBack = w.switchedFrom !== null && sameModel(w.switchedFrom, next)
    return isBack ? { ...w, model: id, switchedFrom: null, switchSeen: false } : { ...w, model: id }
  }
  // The same model: keep the fuller name ("Opus 5.5" over the alias "Opus").
  if (sameModel(prev, next)) return next.length >= prev.length ? { ...w, model: id } : w
  const from = w.switchedFrom !== null && !w.switchSeen ? w.switchedFrom : prev
  const switched = sameModel(from, next) ? null : from
  // The old effort may not apply to the new model: `showSetEffort` then reads the new one's.
  return { ...w, model: id, effort: null, switchedFrom: switched, switchSeen: false }
}

/** A main request as sent: its model and effort; the same state when neither moved. */
export const withStep = (w: Weather, model: string, effort: string | null): Weather => {
  const named = withModel(w, model)
  const isSame = named.model === w.model && named.switchedFrom === w.switchedFrom && named.switchSeen === w.switchSeen
  return isSame && w.effort === effort ? w : { ...named, effort }
}

/**
 * What a reading added goes to the loop whose response it followed: an
 * agent's, or yours (the main loop, and the engine's own forks).
 */
export const credit = (w: Weather, loop: string | undefined, usd: number): Weather => {
  const agent = loop === undefined ? undefined : w.agents[loop]
  if (!agent || usd <= 0) return w
  return { ...w, agentSpent: w.agentSpent + usd, agents: { ...w.agents, [loop!]: { ...agent, spent: agent.spent + usd } } }
}

/** A reading into the state, its spend to the loop and the model it followed (applyUsage). */
export const withTaken = (cur: Weather, usage: Usage, now: number, loop?: string, modelId?: string | null, fresh = false): Weather => {
  const taken = withUsage(cur, usage, now, modelId, fresh)
  const next = credit(taken, loop, taken.spent - cur.spent)
  // Between your turns, what is spent (a background agent's replies) still counts as the last turn's.
  return next.turnStartSpent === null && next.lastStart && next.spent > cur.spent ? withLast(next, next.lastStart) : next
}

export const nextOrder = (w: Weather) => Math.max(0, ...Object.values(w.agents).map(a => a.order)) + 1

export const withAgent = (w: Weather, id: string, patch: Partial<Agent>): Weather => {
  const agent = w.agents[id]
  return agent ? { ...w, agents: { ...w.agents, [id]: { ...agent, ...patch } } } : w
}

/** Running and idle agents (a background agent, a teammate): the finished ones leave. */
const stillOn = (agents: Weather['agents']): Weather['agents'] =>
  Object.fromEntries(Object.entries(agents).filter(([, a]) => a.status === 'running' || a.status === 'idle'))

/** What the agent list says about a loop id: one it names is an agent, else an engine fork. */
export type LoopInfo = { type: string; description: string; status: string; teammateId?: string; name?: string; parentId?: string }

/** A loop id first seen: an agent the spawn hook missed (`info`), or an engine fork (none). */
export const withLoop = (cur: Weather, id: string, info: LoopInfo | undefined, now: number): Weather => {
  if (cur.agents[id] || cur.forks.includes(id)) return cur
  if (!info) return { ...cur, forks: [...cur.forks, id].slice(-MAX_FORKS) }
  const isTeammate = info.teammateId !== undefined
  const agent: Agent = {
    type: isTeammate ? (info.name ?? 'teammate') : info.type,
    description: info.description,
    model: null,
    effort: null,
    status: statusOf(info.status),
    spent: 0,
    background: false,
    teammate: isTeammate,
    parentId: info.parentId ?? null,
    workflow: null,
    compacted: false,
    startedAt: now,
    endedAt: null,
    order: nextOrder(cur),
  }
  return { ...cur, agents: { ...cur.agents, [id]: agent } }
}

/** What an agent's spawn says about it. */
export type Spawn = {
  type: string
  description: string
  model?: string | null
  background: boolean
  teammate: boolean
  parentId: string | null
  workflow: string | null
}

/** An agent starts (or starts again): what it is; its spend, start and place in the list are kept. */
export const withSpawn = (cur: Weather, id: string, s: Spawn, now: number): Weather => {
  const prev = cur.agents[id]
  const agent: Agent = {
    type: s.type,
    description: s.description,
    model: s.model ?? prev?.model ?? null,
    effort: prev?.effort ?? null,
    status: 'running',
    spent: prev?.spent ?? 0,
    background: s.background,
    teammate: s.teammate,
    parentId: s.parentId,
    workflow: s.workflow,
    compacted: false,
    startedAt: prev?.startedAt ?? now,
    endedAt: null,
    order: prev?.order ?? nextOrder(cur),
  }
  return { ...cur, agents: { ...cur.agents, [id]: agent }, forks: cur.forks.filter(f => f !== id) }
}

/** An agent's run ended: finished, failed, stopped, or a teammate gone idle. */
export const withAgentEnd = (cur: Weather, id: string, reason: string, model: string | undefined, now: number): Weather => {
  const agent = cur.agents[id]
  if (!agent) return cur
  const ended = withAgent(cur, id, { status: endStatus(reason, agent.teammate), endedAt: now, model: model ?? agent.model })
  // Its last reply is not in any reading yet (a reading is taken before its reply is billed).
  return { ...ended, serverDue: true }
}

/**
 * The first reading of a session (not a hot reload): the window, the fill, the limits; a saved reading if the engine has none.
 * Not where auto-compact runs: `readCompact` alone writes that, one read at a time.
 */
export const withFirst = (cur: Weather, usage: Usage, saved: Saved | undefined, rates: Record<string, number>, now: number): Weather => {
  const estimate = usage.context.breakdown?.totalTokens
  const live = copyLimits(usage.rateLimits)
  return {
    ...cur,
    ...(usage.cost ? addSpend(cur, usage.cost.usd, usage.startedAt) : {}),
    rates,
    window: usage.context.window,
    tokens: usage.context.tokens ?? estimate ?? null,
    isEstimate: usage.context.tokens === undefined && estimate !== undefined,
    limits: live.length > 0 ? live : saved ? reviveLimits(saved.limits, now) : [],
    limitsAsOf: live.length > 0 || !saved ? null : saved.at,
    // A reading the engine already held is of unknown age; a saved one says when it was read.
    limitsAt: live.length > 0 ? cur.limitsAt : (saved?.at ?? 0),
    seen: live.length > 0 ? JSON.stringify(live) : cur.seen,
    now,
  }
}

// Another session's saved reading this fresh is a fair baseline for a turn.
export const FRESH_MS = 60_000

/** Your turn begins: its baselines. */
export const withTurnStart = (cur: Weather, usage: Usage | undefined, rates: Record<string, number> | undefined, now: number): Weather => {
  const w = withInstance(usage ? withUsage(cur, usage, now) : cur)
  // Limits only saved by an earlier session are not a fair baseline, unless read just now.
  const isFair = w.limitsAsOf === null || now - w.limitsAt < FRESH_MS
  return {
    ...w,
    rates: rates ?? w.rates,
    turnStartTokens: w.tokens,
    turnStartSpent: w.spent,
    turnStartFable: w.modelSpent?.usd[FABLE] ?? 0,
    turnStartLimits: isFair ? Object.fromEntries(w.limits.map(l => [l.kind, l.percentUsed])) : null,
    // The turn before is over for good: what is spent from here is this one's.
    lastStart: null,
    // Finished agents were shown through the turn after: they go now.
    agents: stillOn(w.agents),
    // A turn on the new model has begun: its end clears the switch note.
    switchSeen: w.switchedFrom !== null ? true : w.switchSeen,
  }
}

/** Your turn ends. `counts`: it got a reply (not Esc at once, not an API error), so it is a turn to measure. */
export const withTurnEnd = (
  cur: Weather,
  usage: Usage | undefined,
  rates: Record<string, number> | undefined,
  now: number,
  counts: boolean,
): Weather => {
  const w = { ...(usage ? withUsage(cur, usage, now) : cur), rates: rates ?? cur.rates }
  const ended = {
    ...w,
    turnStartLimits: null,
    turnStartTokens: null,
    turnStartSpent: null,
    turnStartFable: null,
  }
  if (!counts) return ended

  const start: TurnStart = { spent: w.turnStartSpent, limits: w.turnStartLimits, fable: w.turnStartFable }
  const figures = withLast(w, start)
  const tokens = usage?.context.tokens
  const last = w.history.at(-1)
  const before = last ?? w.turnStartTokens
  const measured = tokens !== undefined && before !== null
  return {
    ...ended,
    history: tokens === undefined ? w.history : pushHistory(w.history, tokens),
    lastDelta: measured ? tokens - before : w.lastDelta,
    lastDeltaCompacted: measured ? w.compacted : w.lastDeltaCompacted,
    lastCompactSpent: measured ? (w.compacted ? w.compactSpent : null) : w.lastCompactSpent,
    compactSpent: measured ? 0 : w.compactSpent,
    compacted: measured ? false : w.compacted,
    lastLimitDelta: figures.lastLimitDelta,
    lastFableDelta: figures.lastFableDelta,
    // Kept until the next turn starts: a background agent's later replies still count as this turn's.
    lastStart: start.spent === null ? null : start,
    // Its last reply is not in any reading yet: the account is asked below, or by the minute timer.
    serverDue: true,
    // A whole turn ran on the new model: the switch note has been read.
    ...(w.switchSeen ? { switchedFrom: null, switchSeen: false } : {}),
  }
}

/** Your conversation compacted: the fill is unknown until the next response, and what it cost is noted. */
export const withCompaction = (cur: Weather, usage: Usage | undefined, now: number, before: Weather | undefined): Weather => {
  const w = usage ? withUsage(cur, usage, now) : cur
  // Its requests run as an unnamed fork, counted as yours: what yours grew by.
  const cost = before ? Math.max(0, w.spent - w.agentSpent - (before.spent - before.agentSpent)) : 0
  return { ...w, tokens: null, isEstimate: false, compacted: true, compactSpent: w.compactSpent + cost }
}

/**
 * /clear and /resume switch conversations with no session.start: drop the old turns, keep the window and the
 * limits with their last-turn change (they belong to the account), and the agents still running.
 */
export const withCleared = (w: Weather, reason: 'clear' | 'resume', now: number): Weather => ({
  ...EMPTY,
  window: w.window,
  compactWindow: w.compactWindow,
  autoCompact: w.autoCompact,
  limits: w.limits,
  limitsAsOf: w.limitsAsOf,
  limitsAt: w.limitsAt,
  seen: w.seen,
  lastLimitDelta: w.lastLimitDelta,
  lastStart: w.lastStart,
  instanceId: w.instanceId,
  usd: w.usd,
  costFrom: w.costFrom,
  spent: w.spent,
  rates: w.rates,
  now: w.now,
  model: w.model,
  effort: w.effort,
  switchedFrom: w.switchedFrom,
  switchSeen: w.switchSeen,
  // A background agent or a teammate outlives the conversation it began in.
  agents: stillOn(w.agents),
  forks: w.forks,
  agentSpent: w.agentSpent,
  // The Fable count belongs to the week, not to one conversation.
  modelSpent: w.modelSpent,
  modelTotals: w.modelTotals,
  lastFableDelta: w.lastFableDelta,
  fableSince: w.fableSince,
  fableAllowance: w.fableAllowance,
  fableFrom: w.fableFrom,
  serverAt: w.serverAt,
  serverDue: w.serverDue,
  // A /clear's new ledger starts at 0: its first reading counts in full.
  clearedAt: reason === 'clear' ? now : null,
  // A new conversation: each limit's total starts over from here (`settle` sets the starts).
  totalFrom: {},
})

/**
 * The limits went (an API key, /logout): nothing to show. The Fable count goes with them, so a turn still on counts
 * its Fable $ from 0 (uf-I6: a null start beside the turn's spend start read as no Fable at all for that turn).
 */
export const withoutLimits = (w: Weather): Weather => ({ ...w, ...NO_LIMITS, turnStartFable: w.turnStartSpent === null ? null : 0 })

/** Each minute: a window whose reset time has passed shows as fresh. */
export const withMinute = (w: Weather, at: number): Weather => ({ ...w, limits: reviveLimits(w.limits, at), now: at })
