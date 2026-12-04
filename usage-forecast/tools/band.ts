// The README picture's band as pieces, printed as JSON: the limit rows by the mod's own `limitRows`, line 1 as
// `register.tsx` draws it. Node only (esbuild does not type-check). From usage-forecast/:
//   npx -y esbuild tools/band.ts --bundle --format=cjs --outfile=<scratch>/band.cjs && node <scratch>/band.cjs > <scratch>/band.json
//   <scratch>/venv/bin/python tools/band.py <scratch>/band.json images/band.png     (venv: pip install pillow)
import { limitRows, MODEL_COLOR, WARN } from '../hooks/rows'
import { fmtTokens, fmtTurnsLeft, HISTORY, isCostly, percentOf, sparkline, turnsLeft, weatherFor } from '../hooks/weather'

const UF = { limitRows, MODEL_COLOR, WARN, fmtTokens, fmtTurnsLeft, HISTORY, isCostly, percentOf, sparkline, turnsLeft, weatherFor }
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
const tokens = 81800, hist = [20000, 35000, 48000, 60000, 71000, 81800]
// A 400k auto-compact window (/autocompact); compaction starts 33k before its end, as /context shows it.
const compactWindow = 400000, compactAt = 367000
const pct = UF.percentOf(tokens, compactWindow), lv = UF.weatherFor(pct), bars = UF.sparkline(hist, compactWindow)
const left = UF.turnsLeft(hist, tokens, compactAt)!
const effort = 'high'
const line1 = [
  { text: '◆ Fable 5.2', color: UF.MODEL_COLOR, bold: true },
  { text: ` ${effort}`, color: UF.isCostly(effort) ? UF.WARN : UF.MODEL_COLOR, bold: UF.isCostly(effort) },
  { text: '  │  ', dim: true },
  { text: `${lv.icon} ${lv.word}`, color: lv.color, bold: true },
  { text: `  ${pct}%`, color: lv.color },
  { text: `  ${UF.fmtTokens(tokens)} / ${UF.fmtTokens(compactWindow)}  ` },
  ...bars.map(b => ({ text: b.ch, color: b.color })),
  { text: '·'.repeat(UF.HISTORY - bars.length), dim: true },
  { text: '  ' },
  { text: `▲ +${UF.fmtTokens(tokens - hist.at(-2)!)} last turn`, dim: true },
  { text: ' · ', dim: true },
  { text: UF.fmtTurnsLeft(left), color: '#8fd3a6' },
]
const rows = UF.limitRows(w, 140, false)
console.log(JSON.stringify([line1, ...rows]))
