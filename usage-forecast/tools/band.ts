// The README picture's band as pieces, printed as JSON: the limit rows by the mod's own `limitRows`, line 1 by
// `line1`. Node only (esbuild does not type-check). From usage-forecast/:
//   npx -y esbuild tools/band.ts --bundle --format=cjs --outfile=<scratch>/band.cjs && node <scratch>/band.cjs > <scratch>/band.json
//   <scratch>/venv/bin/python tools/band.py <scratch>/band.json images/band.png     (venv: pip install pillow)
import { line1 } from '../hooks/line1'
import { limitRows } from '../hooks/rows'

const UF = { limitRows }
declare const console: { log(text: string): void }
const NOW = new Date(2026, 10, 14, 14, 20).getTime()
const at = (d: number, h: number) => new Date(2026, 10, d, h, 0).toISOString()
const w: any = {
  now: NOW, limitsAsOf: null, limitsAt: NOW, spent: 10, rates: {}, turnStartSpent: null, turnStartLimits: null, turnStartFable: null,
  limits: [
    { kind: 'five_hour', percentUsed: 34, resetsAt: at(14, 16) },
    { kind: 'seven_day', percentUsed: 42, resetsAt: at(19, 16) },
    { kind: 'weekly_fable', percentUsed: 55, resetsAt: at(16, 18) },
  ],
  lastLimitDelta: { five_hour: 0.4, seven_day: 0.1 }, lastFableDelta: 0.2, fableAllowance: 50, fableSince: null,
  modelSpent: { usd: { Fable: 8 } }, modelTotals: { usd: {} },
  totalFrom: { five_hour: { spent: 0, fable: 0, pct: 27.8 }, seven_day: { spent: 0, fable: 0, pct: 40.6 } },
}
// A 400k auto-compact window (/autocompact).
Object.assign(w, {
  model: 'claude-fable-5-2', effort: 'high', switchedFrom: null, window: 1_000_000, autoCompact: true, compactWindow: 400000,
  tokens: 81800, isEstimate: false, history: [20000, 35000, 48000, 60000, 71000, 81800], lastDelta: 81800 - 71000, lastDeltaCompacted: false,
})
// Line 1 by the mod's own `line1`.
const first = line1(w)
const rows = UF.limitRows(w, 140, false)
console.log(JSON.stringify([first, ...rows]))
