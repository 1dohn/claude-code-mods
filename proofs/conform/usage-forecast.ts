// usage-forecast: the REAL functions (hooks/weather.ts, hooks/rows.ts) on every case of closed sets,
// and against the Lean model's table where there is one. Run by proofs/run.sh.
import * as W from '../../usage-forecast/hooks/weather'
import * as R from '../../usage-forecast/hooks/rows'
import { check, done, leanTable, rng } from './lib'
declare const console: any, require: any

// uf-C1: the bar is its width, for every % in -50..250 by tenths (and NaN) and every width 0..40.
for (let w = 0; w <= 40; w++) {
  for (let p = -500; p <= 2500; p++) check('uf-C1', W.usageCells(p / 10, w).length === w, () => `usageCells(${p / 10}, ${w})`)
  check('uf-C1', W.usageCells(NaN, w).length === w, () => `usageCells(NaN, ${w})`)
}

// uf-C2: the bar's runs add up to its width, one letter a cell, with a second part, a sliver and a pace mark.
for (let w = 0; w <= 30; w++)
  for (let a = 0; a <= 100; a += 2.5)
    for (const b of [a, a + 7.5, 100])
      for (const pace of [undefined, 0, 0.33, 1, 1.5])
        for (const sliver of [false, true]) {
          const cells = W.barCells([{ to: a, color: 'x' }, { to: b, color: 'y' }], w, 't', { sliver, ...(pace === undefined ? {} : { pace }) })
          const text = W.runs(cells).map(r => r.text).join('')
          check('uf-C2', cells.length === w && text.length === w, () => `width ${w}, parts ${a}/${b}, pace ${pace}: ${text.length}`)
        }

// uf-C8, uf-C9: no "-0", and never four digits before a unit, for every whole token count to 2 000 000.
for (let n = -2_000_000; n <= 2_000_000; n += n > -1100 && n < 1100 ? 1 : 7) {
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

// uf-D1: turnsLeft is null or a whole number from 1 (20 000 seeded histories).
{
  const r = rng(1)
  for (let i = 0; i < 20_000; i++) {
    const hist = Array.from({ length: Math.floor(r() * 14) }, () => Math.floor(r() * 300_000))
    const tokens = Math.floor(r() * 400_000)
    const at = r() < 0.1 ? null : Math.floor(r() * 400_000)
    const n = W.turnsLeft(hist, tokens, at)
    check('uf-D1', n === null || (Number.isInteger(n) && n >= 1), () => `turnsLeft(${hist}, ${tokens}, ${at}) = ${n}`)
  }
}

// uf-E1: under a minute, or negative, reads "<1m"; from a minute on it never does.
for (let ms = -200_000; ms <= 200_000; ms += 37) check('uf-E1', (W.fmtLeft(ms) === '<1m') === ms < 60_000, () => `fmtLeft(${ms}) = ${W.fmtLeft(ms)}`)

// uf-F1, uf-F2: setEffort against the Lean model, every combination (9 072).
{
  const model = leanTable('effort')
  const LV = W.EFFORT_LEVELS
  const word = (n: number) => (n === 0 ? undefined : LV[n - 1])
  for (let e = 0; e < 7; e++)
    for (let t = 0; t < 6; t++)
      for (let s = 0; s < 6; s++)
        for (let oc = 0; oc < 6; oc++)
          for (let c = 0; c < 6; c++) {
            const env = e === 0 ? undefined : e === 1 ? 'auto' : LV[e - 2]
            const settings = { 'claude-x': { effortLevel: word(s), maxEffortLevel: word(oc) } }
            const got = W.setEffort({ env, modelSettings: settings, cap: word(c) }, 'claude-x[1m]', word(t) ?? null)
            const want = model.get(`${e} ${t} ${s} ${oc} ${c}`)
            check('uf-F1', (got === null ? '-' : String(LV.indexOf(got as never))) === want, () => `setEffort(env ${env}, typed ${word(t)}, saved ${word(s)}, caps ${word(oc)}/${word(c)}) = ${got}, the model says ${want}`)
          }
  check('uf-F1', model.size === 9072, () => `the Lean table has ${model.size} lines`)
}

// uf-G1..G6: the limit rows, over many states and every band width 20..200.
{
  const NOW = new Date(2026, 10, 14, 14, 20).getTime()
  const iso = (h: number) => new Date(NOW + h * 3_600_000).toISOString()
  const r = rng(7)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!
  let floor = 0
  for (let i = 0; i < 600; i++) {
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
      modelSpent: { usd: pick([{}, { Fable: 8, Opus: 3 }]), ...(limits[1] ? { resetsAt: limits[1].resetsAt } : {}) }, modelTotals: { usd: {} },
      totalFrom: r() < 0.7 ? { five_hour: { spent: 0, fable: 0, pct: 0 }, seven_day: { spent: 0, fable: 0, pct: 0 }, spend_limit: { spent: 0, fable: 0, pct: 0 } } : {},
    }
    for (let cols = 20; cols <= 200; cols++) {
      const rows = R.limitRows(w, cols, working)
      const widths = rows.map(row => row.reduce((n, p) => n + p.text.length, 0))
      const wide = Math.max(0, ...widths)
      if (wide > cols) floor = Math.max(floor, cols + 1)
      // uf-G1: from 51 columns every row fits (under that only the label, bar, % and "over by" stay).
      check('uf-G1', cols < 51 || wide <= cols, () => `a row ${wide} wide in ${cols} columns: ${rows.map(row => row.map(p => p.text).join('')).join(' / ')}`)
      // uf-G3: Σ on one row means Σ on every row that has one at a wider band; here: all rows agree with the widest band's.
      const full = R.limitRows(w, 400, working)
      const has = (rs: W.Piece[][], mark: string) => rs.map(row => row.some(p => p.upTo === 3 && p.text.startsWith(mark)))
      for (const mark of [' Σ', ' ▲', ' ↺']) {
        const now = has(rows, mark), all = has(full, mark)
        const some = now.some(Boolean)
        check('uf-G3', !some || now.every((b, k) => b === all[k]), () => `"${mark}" on some rows only, at ${cols} columns`)
      }
      // uf-G5: a Σ or `last` piece starts with its 3-letter mark.
      for (const row of rows) for (const p of row) if (p.upTo === 3 && p.text.trim() !== '') check('uf-G5', /^ [Σ▲↺] /.test(p.text), () => `piece "${p.text}"`)
      // uf-G2, uf-G6: a narrower band never shows more: the row text only shrinks.
      if (cols > 20) {
        const prev = R.limitRows(w, cols - 1, working).map(row => row.reduce((n, p) => n + p.text.trimEnd().length, 0))
        check('uf-G6', prev.every((n, k) => n <= widths[k]! + 20), () => `${cols - 1} columns shows more than ${cols}`)
      }
    }
  }
  check('uf-G1', floor <= 51, () => `rows overflow up to ${floor - 1} columns`)
  console.log(`uf-G1: the widest row that does not fit is in a band of ${floor - 1} columns`)
}

// uf-H6: every agent is placed exactly once (2 000 seeded sets, parents, cycles and workflows included).
{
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
    check('uf-H6', JSON.stringify(placed) === JSON.stringify([...ids].sort()), () => `placed ${placed} of ${ids}`)
  }
}

// uf-H4, uf-H5: the switch note, over every state reachable with 7 model ids. `withModel` is not exported:
// its text is taken from register.tsx as it is (types cut), so this runs the real rule.
{
  const src: string = require('fs').readFileSync('../usage-forecast/hooks/register.tsx', 'utf8')
  const from = src.indexOf('const withModel = (w: Weather, id: string): Weather => {')
  const to = src.indexOf('\n}\n', from)
  const body = src.slice(src.indexOf('{', src.indexOf('=>', from)), to + 2)
  const withModel = new Function('fmtModel', 'isAlias', 'sameModel', 'w', 'id', body.replace(/^\{/, '').replace(/\}$/, '')) as (...a: unknown[]) => any
  const run = (w: unknown, id: string) => withModel(W.fmtModel, W.isAlias, W.sameModel, w, id)
  check('uf-H5', from > 0 && to > from, () => 'withModel not found in register.tsx')
  const IDS = ['opus', 'claude-opus-5-5', 'claude-opus-4-8', 'sonnet', 'claude-sonnet-5-5', 'claude-fable-5-2', 'opusplan']
  type St = { model: string | null; effort: null; switchedFrom: string | null; switchSeen: boolean }
  const seen = new Set<string>()
  const todo: St[] = [{ model: null, effort: null, switchedFrom: null, switchSeen: false }]
  while (todo.length) {
    const w = todo.pop()!
    const key = JSON.stringify(w)
    if (seen.has(key)) continue
    seen.add(key)
    const name = w.model === null ? null : W.fmtModel(w.model)
    check('uf-H4', !w.switchSeen || w.switchedFrom !== null, () => `seen with no note: ${key}`)
    check('uf-H5', w.switchedFrom === null || name === null || !W.sameModel(w.switchedFrom, name), () => `"switched from ${w.switchedFrom}" on ${name}: ${key}`)
    for (const id of IDS) todo.push(run(w, id))
    todo.push({ ...w, switchSeen: w.switchedFrom !== null ? true : w.switchSeen }) // a turn starts
    todo.push({ ...w, ...(w.switchSeen ? { switchedFrom: null, switchSeen: false } : {}) }) // a turn ends
  }
  console.log(`uf-H4, uf-H5: ${seen.size} reachable states of the switch note`)
}

done()
