import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Limit, Weather } from '../types'
import { AGENT_COLOR, line1 } from './line1'
import { limitRows, MODEL_COLOR, thisDeltaOf } from './rows'
import {
  EMPTY,
  reloaded,
  settle,
  sharable,
  withAgent,
  withAgentEnd,
  withAnswer,
  withCleared,
  withCompact,
  withCompaction,
  withFirst,
  withInstance,
  withLoop,
  withMinute,
  withModel,
  withoutLimits,
  withShared,
  withSpawn,
  withStep,
  withTaken,
  withTurnEnd,
  withTurnStart,
  withUsage,
} from './state'
import type { Saved, Server, Usage } from './state'
import {
  AGENT_ICONS,
  FABLE_KIND,
  agentEntries,
  fitItems,
  fmtLeft,
  fmtModel,
  fmtPct,
  learnRate,
  parentOf,
  sameWindow,
  serverLimits,
  setEffort,
  shareOf,
  sumLedgers,
  typedEffort,
} from './weather'
import type { AgentEntry, Anchor, EffortFacts, ModelLedger, Piece, Spend } from './weather'

const weather = atom({ plugin: 'usage-forecast', key: 'weather' } as const, EMPTY)

/** Every change goes through here: the session totals' starts keep up with the readings (`rebaseTotals`). */
const save = ($: EngineInterface, change: (w: Weather) => Weather) => update($, weather, cur => settle(change(cur)))

// The newest reading any session took (`at`: when it was read), shared so a new session shows it at
// once and an idle one follows the others. Never the account's Fable limit: that has its own key.
const STORE_KEY = 'lastLimits'
// The account's own usage answer, as the last session to ask got it.
const SERVER_KEY = 'server'
// Each session's spend under its own key, so no two sessions write one key;
// the learned rates beside them.
const SPEND_PREFIX = 'spend.'
const RATES_KEY = 'rates.v2'
// Rates learned before a /clear's spend was counted: too high, so dropped.
const OLD_RATES_KEY = 'rates'
type SpendEntry = { usd: number; at: number }
type Rates = Record<string, Anchor>
// A session idle this long has stopped: its entry goes. One still open re-saves its own daily.
const DAY_MS = 24 * 60 * 60_000
const SPEND_TTL_MS = 8 * DAY_MS

// Each session's $ by model family in the parent limit's window, under its
// own key; and when the count began (`models.since`), written once.
const MODELS_PREFIX = 'models.'
const SINCE_KEY = 'models.since'
type ModelEntry = ModelLedger & { at: number }
type Since = { at: number; resetsAt?: string }

const STATE_WORDS = { running: 'running', done: 'done', idle: 'waiting', failed: 'failed', killed: 'stopped' } as const
const ICON_COLORS = { running: AGENT_COLOR, done: 'green', failed: 'red', killed: undefined, idle: undefined } as const
// Reads of the auto-compact window, one at a time in call order: side by side, the minute's read could answer
// before an /autocompact and land after the command's own, putting the old window back (uf-I2, tla/Compact).
let compactRuns: Promise<unknown> = Promise.resolve()

/**
 * Reads where auto-compact runs now: the settings, the account or the model may move it. A local count (`summary`)
 * that sends no request. A failure keeps what was read before. The only writer of the auto-compact fields.
 */
function readCompact($: EngineInterface): Promise<void> {
  const mine = compactRuns.then(async () => {
    const usage = await $.session.usage({ breakdown: 'summary' }).catch(() => undefined)
    if (usage?.context.breakdown) await save($, w => withCompact(w, usage.context.breakdown))
  })
  compactRuns = mine.catch(() => {})
  return mine
}

/** What the environment and the settings say about effort; a read with no answer says nothing. */
async function effortFacts($: EngineInterface): Promise<EffortFacts> {
  const facts: EffortFacts = { env: undefined, modelSettings: undefined, cap: undefined }
  try {
    facts.env = await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')
  } catch {
    // Unset.
  }
  try {
    facts.modelSettings = await $.settings.read({ key: 'modelSettings' })
    facts.cap = await $.settings.read({ key: 'maxEffortLevel' })
  } catch {
    // No settings: no saved level.
  }
  return facts
}

/** The level the settings and the environment name for the main loop's model; null for none. */
async function savedEffort($: EngineInterface): Promise<string | null> {
  try {
    return setEffort(await effortFacts($), (await read($, weather)).model)
  } catch {
    return null
  }
}

/**
 * The engine tells no one when the effort changes, and a reply names its own only once sent. So the band shows the
 * level the session is set to as soon as something names one: at the start and after a model switch the saved one,
 * after `/effort max` the typed one. After a bare `/effort` or `/model` (a slider) only a saved level other than
 * `before` (none saved any more: none shown): a slider closed with no pick, or a pick for this session only, leaves
 * the settings as they were, and what the last reply ran at stays. Never fails its caller.
 */
async function showSetEffort($: EngineInterface, typed: string | null = null, before?: string | null): Promise<void> {
  try {
    const facts = await effortFacts($)
    await save($, w => {
      const saved = setEffort(facts, w.model)
      const effort =
        typed !== null ? setEffort(facts, w.model, typed) : before === undefined ? (saved ?? w.effort) : saved !== before ? saved : w.effort
      return effort === w.effort ? w : { ...w, effort }
    })
  } catch {
    // The next reply names it.
  }
}

/**
 * Shares this session's reading with the others, unless one as new is there
 * already; says whether it did. Only then is this reading the newest there is:
 * a rate learned from an older one would be measured against too much spend.
 */
async function saveLimits($: EngineInterface, w: Weather): Promise<boolean> {
  const live = sharable(w.limits)
  if (w.limitsAsOf !== null || live.length === 0) return false
  const saved = (await $.store.get(STORE_KEY)) as Saved | undefined
  // One as new and no different is the same reading (this session took it from there).
  const isSame = saved !== undefined && saved.at === w.limitsAt && JSON.stringify(saved.limits) === JSON.stringify(live)
  if (saved && (saved.at > w.limitsAt || isSame)) return false
  await $.store.set(STORE_KEY, { limits: live, at: w.limitsAt } satisfies Saved)
  return true
}

const hasCount = (ledger: ModelLedger | undefined): boolean => Object.values(ledger?.usd ?? {}).some(n => n > 0)

// The count of Fable is drawn only while the account gives no Fable limit of its own.
const showsCount = (w: Weather): boolean => !w.limits.some(l => l.kind === FABLE_KIND)

// Puts this session's spend, and its count by model, where the other sessions can add them up.
// A session that spent nothing leaves no entry: a missing one counts as 0.
async function saveSpend($: EngineInterface, w: Weather, now: number) {
  if (!w.instanceId) return
  if (w.spent > 0) await $.store.set(SPEND_PREFIX + w.instanceId, { usd: w.spent, at: now } satisfies SpendEntry)
  if (parentOf(w.limits) && hasCount(w.modelSpent)) {
    await $.store.set(MODELS_PREFIX + w.instanceId, { ...w.modelSpent, at: now } satisfies ModelEntry)
  }
}

// A session open for days re-saves its entry daily, so it is never dropped as stopped.
async function touchSpend($: EngineInterface, w: Weather, now: number) {
  if (!w.instanceId || w.spent <= 0) return
  const entry = (await $.store.get(SPEND_PREFIX + w.instanceId)) as SpendEntry | undefined
  if (!entry || now - entry.at > DAY_MS) await saveSpend($, w, now)
}

/**
 * Adds up the other sessions' counts of the parent's current window, drops
 * old and empty ones, and notes when the count began (once, the first time
 * anything is booked: "since Thu" shows until that window resets).
 */
async function countModels($: EngineInterface, now: number) {
  try {
    const w = await read($, weather)
    const parent = parentOf(w.limits)
    const others: Record<string, number> = {}
    for (const key of await $.store.keys()) {
      if (!key.startsWith(MODELS_PREFIX) || key === SINCE_KEY) continue
      const entry = (await $.store.get(key)) as ModelEntry | undefined
      if (!entry) continue
      const isOwn = key === MODELS_PREFIX + w.instanceId
      // Stopped, a week that is over, or nothing counted: it can never add anything.
      const isOver = entry.resetsAt !== undefined && Date.parse(entry.resetsAt) <= now
      if (now - entry.at > SPEND_TTL_MS || (!isOwn && (isOver || !hasCount(entry)))) {
        await $.store.delete(key)
        continue
      }
      if (isOwn || parent?.resetsAt === undefined) continue
      for (const [family, usd] of Object.entries(sumLedgers([entry], parent.resetsAt))) others[family] = (others[family] ?? 0) + usd
    }
    let since = (await $.store.get(SINCE_KEY)) as Since | undefined
    const own = sumLedgers([w.modelSpent ?? EMPTY.modelSpent], parent?.resetsAt)
    const booked = [...Object.values(others), ...Object.values(own)].some(n => n > 0)
    if (!since && parent && booked) {
      // A count that began at 0% missed nothing: no "since".
      since = parent.percentUsed > 0 && parent.resetsAt !== undefined ? { at: now, resetsAt: parent.resetsAt } : { at: now }
      await $.store.set(SINCE_KEY, since)
    }
    const fableSince = since?.resetsAt !== undefined && parent && sameWindow(since.resetsAt, parent.resetsAt) ? since.at : null
    const modelTotals: ModelLedger = parent?.resetsAt === undefined ? { usd: {} } : { usd: others, resetsAt: parent.resetsAt }
    // Nothing new: no write, so nothing is drawn again.
    if (fableSince === w.fableSince && JSON.stringify(modelTotals) === JSON.stringify(w.modelTotals)) return
    await save($, cur => ({ ...cur, modelTotals, fableSince }))
  } catch {
    // The row shows what it had; the next save counts again.
  }
}

// The limits went (an API key, /logout): the counts go with them.
async function dropModels($: EngineInterface) {
  try {
    for (const key of await $.store.keys()) if (key.startsWith(MODELS_PREFIX)) await $.store.delete(key)
  } catch {
    // Dropped after 8 days anyway.
  }
}

// The account's usage answer: what /usage and claude.ai read. Claude Code passes a mod no Fable limit, but its
// answer holds one, and the account's Session and Week as they stand now. Asked with the session's own login,
// at most once a minute on this computer: every session shares the answer.
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage?skip_spend=1'
const SERVER_EVERY_MS = 60_000

// Asks, one at a time in call order: side by side (the minute's, a turn's end, an agent's), both could pass the
// once-a-minute check before either noted its ask, and the older answer could land last and put the older Fable
// figure back (uf-A13; not seen in the test harness, which runs them one after another).
let askRuns: Promise<unknown> = Promise.resolve()

/**
 * Takes the account's answer: one another session got within the minute, or
 * a new one. An answer of another shape, or none at all (no login, a
 * gateway, traffic switched off), leaves things as they are: the Fable row
 * falls back to the mod's own count. Never fails its caller.
 */
function askServer($: EngineInterface): Promise<void> {
  const mine = askRuns.then(() => askOnce($))
  askRuns = mine.catch(() => {})
  return mine
}

async function askOnce($: EngineInterface) {
  try {
    const now = await $.clock.now()
    const shared = (await $.store.get(SERVER_KEY)) as Server | undefined
    const w = await read($, weather)
    const isFresh = shared !== undefined && now - shared.at < SERVER_EVERY_MS
    if (isFresh ? shared.at <= w.serverAt : now - (w.serverAt ?? 0) < SERVER_EVERY_MS) return
    // Its own ask answers for what ended before it; another session's answer may not.
    if (!isFresh) await save($, cur => ({ ...cur, serverAt: now, serverDue: false }))
    const auth = await $.session.authorize()
    if (auth?.kind !== 'bearer') return
    if (isFresh) {
      await save($, cur => withAnswer(cur, shared, now))
      return
    }
    const res = await $.http.fetch(USAGE_URL, { headers: { 'Content-Type': 'application/json' }, auth: auth.handle })
    if (!res.ok) return
    const answer = serverLimits(res.text)
    if (!answer) return
    const entry: Server = { at: now, ...answer }
    await $.store.set(SERVER_KEY, entry)
    await save($, cur => withAnswer(cur, entry, now))
  } catch {
    // What is held stands until the next answer.
  }
}

/**
 * Takes what another session read, or was told by the account, when it is
 * newer than what this one holds: an idle session's bars follow the others.
 * Never for a session with no limits of its own (an API key).
 */
async function syncShared($: EngineInterface, now: number) {
  try {
    const w = await read($, weather)
    if (w.limits.length === 0) return
    const saved = (await $.store.get(STORE_KEY)) as Saved | undefined
    const answer = (await $.store.get(SERVER_KEY)) as Server | undefined
    if (!(saved && saved.at > w.limitsAt) && !(answer && answer.at > w.serverAt)) return
    await save($, cur => withShared(cur, saved, answer, now))
  } catch {
    // The bars show what they had; the next minute looks again.
  }
}

const ratesOf = (rates: Rates): Record<string, number> =>
  Object.fromEntries(Object.entries(rates).flatMap(([kind, a]) => (a.rate === null ? [] : [[kind, a.rate]])))

/**
 * Learns each window's % per dollar from a live reading and every session's
 * spend, and hands back the rates; with no reading, the rates as they stand.
 */
async function learn($: EngineInterface, live: readonly Limit[], now: number): Promise<Record<string, number>> {
  const rates = ((await $.store.get(RATES_KEY)) ?? {}) as Rates
  if (live.length === 0) return ratesOf(rates)

  const spend: Spend = {}
  for (const key of await $.store.keys()) {
    if (key === OLD_RATES_KEY) await $.store.delete(key)
    if (!key.startsWith(SPEND_PREFIX)) continue
    const entry = (await $.store.get(key)) as SpendEntry | undefined
    if (!entry) continue
    // Stopped, or never spent anything (a missing entry counts as 0): it goes.
    if (now - entry.at > SPEND_TTL_MS || !(entry.usd > 0)) await $.store.delete(key)
    else spend[key.slice(SPEND_PREFIX.length)] = entry.usd
  }
  const next: Rates = { ...rates }
  for (const limit of live) next[limit.kind] = learnRate(rates[limit.kind], limit, spend)
  if (JSON.stringify(next) !== JSON.stringify(rates)) await $.store.set(RATES_KEY, next)
  return ratesOf(next)
}

/**
 * Makes sure a loop id is known: an agent the spawn hook missed is filled in
 * from the agent list; one no list names is an engine fork, counted as yours.
 */
async function ensureLoop($: EngineInterface, id: string) {
  const w = await read($, weather)
  if (w.agents[id] || w.forks.includes(id)) return
  const info = (await $.agent.list().catch(() => [])).find(a => a.id === id)
  const now = await $.clock.now()
  await save($, cur => withLoop(cur, id, info, now))
}

/**
 * A reading into the state, its spend to the loop and the model it followed.
 * `persist` (a measurement the engine pushed): shared with the other sessions
 * and learned from too.
 */
async function applyUsage($: EngineInterface, usage: Usage, persist: boolean, loop?: string, modelId?: string | null, fresh = false) {
  try {
    const now = await $.clock.now()
    let before = 0
    let hadCount = false
    const w = await save($, cur => {
      before = cur.spent
      hadCount = hasCount(cur.modelSpent)
      return withTaken(cur, usage, now, loop, modelId, fresh)
    })
    if (persist || w.spent !== before) await saveSpend($, w, now)
    // Every session's counts are added up again when it matters: a pushed measurement, or this
    // session's first count of the window ("since" is noted then). Not at every reply.
    if (showsCount(w) && (persist || (!hadCount && hasCount(w.modelSpent)))) await countModels($, now)
    if (persist) {
      const rates = await learn($, (await saveLimits($, w)) ? sharable(w.limits) : [], now)
      await save($, cur => ({ ...cur, rates }))
    }
  } catch {
    // A failed refresh only skips one reading; never disturb the event.
  }
}

// A compaction finished: an agent's marks it, yours blanks the fill and notes what it cost.
async function noteCompaction($: EngineInterface, agentId: string | undefined, isMain: boolean, before: Weather | undefined) {
  if (agentId !== undefined) {
    // An agent compacted its own transcript: yours is untouched.
    await save($, w => withAgent(w, agentId, { compacted: true }))
  } else if (isMain) {
    const usage = await $.session.usage().catch(() => undefined)
    const now = await $.clock.now()
    await save($, cur => withCompaction(cur, usage, now, before))
    await readCompact($)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)

    // Each minute: a window whose reset time has passed shows as fresh; what the
    // other sessions read or were told since is taken; their Fable counts, and
    // "since" going at the reset, follow; then the account's answer, for a turn
    // that ended too soon after the last ask, or one still running.
    $.clock.every(60_000, () => {
      void $.clock
        .now()
        .then(async at => {
          await save($, cur => withMinute(cur, at))
          await syncShared($, at)
          const w = await read($, weather)
          if (showsCount(w)) await countModels($, at)
          // While your turn runs too: the account's figure keeps the live Fable bar honest through a long turn.
          if (w.serverDue || w.turnStartSpent !== null) await askServer($)
          await touchSpend($, w, at)
          // The settings are shared: another session's /autocompact, or a hand edit, shows within the minute.
          await readCompact($)
        })
        .catch(() => {})
    })

    try {
      // A hot reload over state saved by an older version: its new fields start empty.
      await save($, reloaded)
      const now = await $.clock.now()
      const w = await save($, withInstance)
      // A hot reload fires session.start again: keep what this session measured.
      if (w.window === 0) {
        // Counted as /context counts it; the local estimate if that fails.
        const usage = await $.session
          .usage({ breakdown: 'full' })
          .catch(() => $.session.usage({ breakdown: 'summary' }))
          .catch(() => $.session.usage())
        const saved = (await $.store.get(STORE_KEY)) as Saved | undefined
        const rates = await learn($, [], now).catch(() => ({}))
        await save($, cur => withFirst(cur, usage, saved, rates, now))
      }
      // Where auto-compact runs, at every start and hot reload: the setting may have moved while the mod was not loaded.
      await readCompact($)
    } catch {
      // No first reading: the band fills in from the first response.
    }
    // What is saved shows at once: the account's last answer, the Fable counts.
    // A new answer follows, not waited for: the session's start is not held by the network.
    const at = await $.clock.now().catch(() => 0)
    await syncShared($, at)
    await countModels($, at)
    void askServer($)

    // Outside the gate above, so a hot reload of an older state fills it too.
    try {
      if ((await read($, weather)).model === null) {
        const model = await $.session.model()
        await save($, cur => (cur.model === null ? withModel(cur, model) : cur))
      }
    } catch {
      // No name yet: the first request names it.
    }
    // The level the session is set to, before any reply (a reload keeps what a reply said).
    try {
      if ((await read($, weather)).effort === null) await showSetEffort($)
    } catch {
      // The first reply names it.
    }
    return result
  })

  // A turn begins: the main loop's, or an agent's run (a teammate's wake too).
  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) {
      // An agent's run is its own: your turn's counters stay as they are.
      try {
        const id = e.agentId
        await ensureLoop($, id)
        await save($, cur => withAgent(cur, id, { status: 'running', endedAt: null }))
      } catch {
        // Listed at its first reply instead.
      }
      return next(e)
    }
    try {
      const now = await $.clock.now()
      const usage = await $.session.usage().catch(() => undefined)
      const rates = await learn($, [], now).catch(() => undefined)
      // The other sessions' newer reading first: the turn counts from where the account stands now.
      await syncShared($, now)
      await save($, cur => withTurnStart(cur, usage, rates, now))
    } catch {
      // Without a baseline this turn just shows no change.
    }
    return next(e)
  })

  // An agent starts: its type, task and where it runs, for the agents line.
  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    try {
      const id = result.agentId
      if (id !== undefined) {
        const now = await $.clock.now()
        const isTeammate = e.isTeammate === true
        await save($, cur =>
          withSpawn(
            cur,
            id,
            {
              type: e.workflow ? 'workflow' : isTeammate ? (result.teammateId?.split('@')[0] ?? e.name ?? 'teammate') : e.subagentType,
              description: e.description,
              model: result.model,
              background: e.background === true,
              teammate: isTeammate,
              parentId: e.parentAgentId ?? null,
              workflow: e.workflow?.runId ?? null,
            },
            now,
          ),
        )
      }
    } catch {
      // Listed from the agent list at its first reply instead.
    }
    return result
  })

  // Live: every model response, mid-turn included, refreshes the figures.
  on('turn.step', async function* ($, e, next) {
    const effort = typeof e.effort === 'string' ? e.effort : typeof e.effort === 'number' ? String(e.effort) : null
    // The main loop's model and effort as sent; a subagent's are its own.
    if (e.agentId === undefined) {
      try {
        const cur = await read($, weather)
        // Most requests name the same model and effort: no write, nothing drawn again.
        if (withStep(cur, e.model, effort) !== cur) await save($, w => withStep(w, e.model, effort))
      } catch {
        // The name stays as it was until the next request.
      }
    }
    const result = yield* next(e)
    try {
      // The model that answered: a fallback's, where it fell back.
      const model = result?.usage?.model ?? e.model
      if (e.agentId !== undefined) {
        const id = e.agentId
        await ensureLoop($, id)
        await save($, cur => withAgent(cur, id, { model, effort }))
      }
      // This response's cost goes to the loop that asked for it, and to its model
      // (an engine fork's too: a compaction's replies are booked to the model that wrote them).
      await applyUsage($, await $.session.usage(), false, e.agentId, model, true)
    } catch {
      // A failed read only skips one refresh; never disturb the turn.
    }
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) {
      // An agent's run ended: finished, failed, stopped, or a teammate gone idle.
      try {
        const id = e.agentId
        await ensureLoop($, id)
        const usage = await $.session.usage().catch(() => undefined)
        const model = e.usage?.model ?? (await read($, weather)).agents[id]?.model
        if (usage) await applyUsage($, usage, false, id, model)
        const now = await $.clock.now()
        await save($, cur => withAgentEnd(cur, id, e.reason, e.usage?.model, now))
        void askServer($)
      } catch {
        // It stays as last seen.
      }
      return result
    }

    try {
      const usage = await $.session.usage().catch(() => undefined)
      const now = await $.clock.now()
      // Ended before any response (Esc at once, an API error): not a turn to count.
      const counts = e.reason === 'answer' || e.usage !== undefined
      const held = await read($, weather)
      const spending = usage ? withUsage(held, usage, now) : held
      if (usage) await saveSpend($, spending, now)
      // Rates are learned only from the newest reading there is: a turn that got no reply has none.
      const isNewest = await saveLimits($, spending).catch(() => false)
      const rates = await learn($, isNewest ? sharable(spending.limits) : [], now).catch(() => undefined)
      await save($, cur => withTurnEnd(cur, usage, rates, now, counts))
      if (showsCount(spending)) await countModels($, now)
      // A changed setting (/config) or model moves the point.
      await readCompact($)
      // Not waited for: the turn's end is not held by the network.
      void askServer($)
    } catch {
      // A failed reading leaves the band as it was; the turn itself is done.
    }
    return result
  })

  // /model, the picker, a fallback: the band shows the new model at once.
  on('classic.PostModelSwitch', async ($, e, next) => {
    if (e.agent_id === undefined) {
      await save($, w => withModel(w, e.to_model))
      await readCompact($)
      // A real switch dropped the old effort: the new model's saved level shows until its first reply.
      if ((await read($, weather)).effort === null) await showSetEffort($)
    }
    return next(e)
    // Only observes: a failure here must never block the switch.
  }).catch(($, e, next) => next(e))

  // /effort, and /model's slider: the new level shows at once, not at the next reply (see `showSetEffort`).
  on('command.run', { command: 'effort' }, async ($, e, next) => {
    const before = await savedEffort($)
    const result = await next(e)
    await showSetEffort($, typedEffort(e.args), before)
    return result
    // Only observes: a failure here must never stop the command (`next(e)` then replays its answer).
  }).catch(($, e, next) => next(e))
  on('command.run', { command: 'model' }, async ($, e, next) => {
    const before = await savedEffort($)
    const result = await next(e)
    await showSetEffort($, null, before)
    return result
  }).catch(($, e, next) => next(e))

  // /autocompact and the /config toggle: the new window shows at once, not after the next turn.
  on('command.run', { command: 'autocompact' }, async ($, e, next) => {
    const result = await next(e)
    await readCompact($)
    return result
    // Only observes: a failure here must never stop the command.
  }).catch(($, e, next) => next(e))
  on('config.set', { key: 'autoCompact' }, async ($, e, next) => {
    const result = await next(e)
    await readCompact($)
    return result
  }).catch(($, e, next) => next(e))

  // Pushed after each main turn and whenever a limit moves a whole point.
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits') && e.rateLimits.length === 0) {
      // The limits left (an API key now, say): stop showing the last ones.
      try {
        await save($, withoutLimits)
        await $.store.delete(STORE_KEY)
        await $.store.delete(SERVER_KEY)
        await dropModels($)
      } catch {
        // Shown again at the next reading.
      }
    }
    // Its cost carries no ledger start, so a stale one can't be told from a
    // /clear: spend is read where `$.session.usage()` gives one.
    await applyUsage($, { context: e.context, rateLimits: e.rateLimits }, true, undefined, undefined, e.changed.includes('rateLimits'))
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    // Your own spend before it, so the compaction's cost can be told apart.
    // A precompute only prepares a summary: the conversation is unchanged.
    const isMain = e.agentId === undefined && e.trigger !== 'precompute'
    const before = isMain ? await read($, weather).catch(() => undefined) : undefined
    const result = await next(e)
    if (result.skip !== undefined) return result
    try {
      await noteCompaction($, e.agentId, isMain, before)
    } catch {
      // The reading stays as it was; the compaction itself is done.
    }
    return result
    // Only observes: a failure here must never block or alter the compaction.
  }).catch(($, e, next) => next(e))


  // /clear and /resume switch conversations with no session.start: drop the old
  // turns, keep the window and the limits with their last-turn change (they
  // belong to the account), and the agents still running. /logout drops the
  // limits too.
  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear' || e.reason === 'resume') {
      const now = await $.clock.now()
      const reason = e.reason
      await save($, w => withCleared(w, reason, now))
    } else if (e.reason === 'logout') {
      await save($, withoutLimits)
      await $.store.delete(STORE_KEY)
      await $.store.delete(SERVER_KEY)
      await dropModels($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const w = await read($, weather)
    // Loose checks: state from an older version may lack these until session.start fills them.
    const name = w.model == null ? null : fmtModel(w.model)
    if (w.window === 0 && w.limits.length === 0 && name === null) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const working = e.props.isWorking
    const agents = w.agents ?? {}
    const entries = agentEntries(agents)
    const viewId = e.props.view?.agentId
    const viewed = viewId === undefined ? undefined : entries.find(x => x.ids.includes(viewId))

    // The running turn's spend.
    const turnSpent = w.turnStartSpent == null ? 0 : w.spent - w.turnStartSpent
    // A Session share for each agent: its spend at the learned rate, or at
    // this turn's own rate before one is learned.
    const session = w.limits.find(l => l.kind === 'five_hour')
    const sessionThis = session ? thisDeltaOf(w, working, session) : undefined
    const sessionRate =
      w.rates.five_hour ?? (sessionThis !== undefined && sessionThis > 0 && turnSpent > 0 ? sessionThis / turnSpent : undefined)

    // Lines 2–5: usage limits, /usage-style bars, saved readings from an
    // earlier session included (rows.ts).
    const drawLine = (key: string, pieces: readonly Piece[]) => (
      <Text key={key} wrap="truncate">
        {pieces.map((p, j) => (
          <Text key={`p${j}`} color={p.color} backgroundColor={p.bg} bold={p.bold} dimColor={p.dim}>
            {p.text}
          </Text>
        ))}
      </Text>
    )
    const rows = limitRows(w, e.props.bodyColumns, working).map((pieces, i) => drawLine(`l${i}`, pieces))

    // The agents: one line, or one row each while you view one of them. With
    // no room left above the prompt, a chip on line 1 instead.
    const room = e.props.maxRows - 1 - rows.length
    const isChip = entries.length > 0 && room <= 0
    const shareText = (x: AgentEntry) => {
      // Nothing yet (no reply in, or no rate to tell): no figure.
      const share = shareOf(x.spent, sessionRate)
      return share ? ` +${fmtPct(share)}%` : ''
    }
    const label = (x: AgentEntry) => {
      const model = x.model === null ? null : fmtModel(x.model)
      return `${x.type}${model ? '·' + model : ''}${x.effort ? ' ' + x.effort : ''}`
    }
    const timeOf = (x: AgentEntry) =>
      x.status === 'running'
        ? fmtLeft(w.now - x.startedAt)
        : x.status === 'done'
          ? `done in ${fmtLeft((x.endedAt ?? w.now) - x.startedAt)}`
          : x.status === 'failed'
            ? 'failed'
            : x.status === 'killed'
              ? 'stopped'
              : 'waiting'
    let agentLines: ReturnType<typeof Text>[] = []
    if (entries.length > 0 && !isChip) {
      const running = entries.filter(x => x.status === 'running').length
      if (viewed && room >= 2) {
        // Each state by its own name, the ones with none left out: a failed agent is not "done".
        const tally = (['running', 'done', 'idle', 'failed', 'killed'] as const)
          .map(st => [entries.filter(x => x.status === st).length, STATE_WORDS[st]] as const)
          .filter(([n]) => n > 0)
          .map(([n, word]) => `${n} ${word}`)
          .join(' · ')
        const total = shareOf(entries.reduce((n, x) => n + x.spent, 0), sessionRate)
        const shown = entries.length > room - 1 ? entries.slice(0, Math.max(0, room - 2)) : entries
        agentLines = [
          <Text key="ah" wrap="truncate">
            <Text color={AGENT_COLOR} bold>
              ⑂ Agents
            </Text>
            <Text dimColor>{`  ${tally}`}</Text>
            {!!total && <Text color={AGENT_COLOR}>{` · +${fmtPct(total)}% of Session`}</Text>}
          </Text>,
          ...shown.map((x, i) => {
            const isViewed = x === viewed
            const desc = x.description.length > 28 ? x.description.slice(0, 27) + '…' : x.description
            return (
              <Text key={`ar${i}`} wrap="truncate" bold={isViewed}>
                <Text dimColor>{isViewed ? ' ▸ ' : '   '}</Text>
                <Text color={ICON_COLORS[x.status]} dimColor={ICON_COLORS[x.status] === undefined}>
                  {AGENT_ICONS[x.status]}{' '}
                </Text>
                <Text dimColor={x.status === 'killed'}>{((x.isChild ? '└ ' : '') + x.type).padEnd(17)}</Text>
                <Text dimColor>{(desc ? `"${desc}"` : '').padEnd(31)}</Text>
                <Text color={MODEL_COLOR}>{((x.model && fmtModel(x.model)) ?? '').padEnd(11)}</Text>
                <Text dimColor>{(x.effort ?? '—').padEnd(7)}</Text>
                <Text color={AGENT_COLOR}>{shareText(x).trim().padStart(6)}</Text>
                <Text dimColor>{`  ${timeOf(x)}${x.compacted ? '  ⟲ compacted' : ''}`}</Text>
              </Text>
            )
          }),
          ...(shown.length < entries.length
            ? [
                <Text key="am" dimColor>
                  {`   +${entries.length - shown.length} more`}
                </Text>,
              ]
            : []),
        ]
      } else {
        const isBackground = entries.every(x => x.background && x.status === 'running')
        const head = `⑂ ${entries.length} agent${entries.length === 1 ? '' : 's'}`
        const extra = isBackground ? ' in background' : running > 0 && running < entries.length ? ` (${running} running)` : ''
        const items = entries.map(x => ({ x, name: label(x), share: shareText(x) }))
        const fits = fitItems(
          head.length + extra.length,
          items.map(it => 4 + it.name.length + (it.x.compacted ? 2 : 0) + it.share.length),
          e.props.bodyColumns,
        )
        agentLines = [
          <Text key="al" wrap="truncate">
            <Text color={AGENT_COLOR} bold>
              {head}
            </Text>
            <Text color={isBackground ? AGENT_COLOR : undefined} dimColor={!isBackground}>
              {extra}
            </Text>
            {items.slice(0, fits).map(({ x, name, share }, i) => (
              <Text key={`ai${i}`} bold={x === viewed}>
                <Text dimColor>{x === viewed ? ' ▸' : '  '}</Text>
                <Text color={ICON_COLORS[x.status]} dimColor={ICON_COLORS[x.status] === undefined}>
                  {AGENT_ICONS[x.status]}{' '}
                </Text>
                <Text dimColor={x.status === 'killed'}>{name}</Text>
                {x.compacted && <Text color={AGENT_COLOR}> ⟲</Text>}
                {share && <Text color={AGENT_COLOR}>{share}</Text>}
              </Text>
            ))}
            {fits < items.length && <Text dimColor>{`  +${items.length - fits} more`}</Text>}
          </Text>,
        ]
      }
    }

    // Line 1 (line1.ts): the model, the agents' chip with no room for their line, the context window.
    const first = line1(w, isChip ? entries.length : null)
    const context = first.length > 0 && drawLine('c', first)

    return (
      <Box flexDirection="column">
        {context}
        {agentLines}
        {rows}
      </Box>
    )
  })
}
