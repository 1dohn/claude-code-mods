// Line 1 of the band (the model, its effort, the context window and its forecast) as pieces of text. Pure:
// register.tsx draws them, tests and scripts (tools/band.ts) read them directly.

import type { Weather } from '../types'
import { MODEL_COLOR, WARN } from './rows'
import { fmtModel, fmtPct, fmtTokens, HISTORY, isCostly, percentOf, roomOf, shareOf, sparkline, weatherFor } from './weather'
import type { Piece } from './weather'

export const AGENT_COLOR = '#5fb8b4'

/** The end of line 1: one turn's news, most telling first. */
const tailOf = (w: Weather, toCompact: number): Piece[] => {
  // For one turn after a model change, that says more than any figure.
  if (w.switchedFrom != null) return [{ text: `↻ switched from ${w.switchedFrom}`, color: MODEL_COLOR }]
  // Unknown until the next response: right after a compaction, a /clear or a /resume.
  if (w.tokens === null) return [{ text: 'measuring…', dim: true }]
  if (w.isEstimate) return [{ text: 'waiting for first reply', dim: true }]
  if (w.lastDelta === null) return []
  if (w.lastDelta < 0 && w.lastDeltaCompacted) {
    // What the compaction itself cost, as a share of the Session bar.
    const cost = w.lastCompactSpent == null ? null : shareOf(w.lastCompactSpent, w.rates.five_hour)
    return [{ text: `▼ −${fmtTokens(-w.lastDelta)} compacted${cost ? ` · +${fmtPct(cost)}%` : ''}`, color: 'green' }]
  }
  // No "compacts in N turns" after it (taken out Dec 10 2026: the user found it mostly wrong).
  if (w.lastDelta < 0) return [{ text: `▼ −${fmtTokens(-w.lastDelta)} last turn`, dim: true }]
  return [{ text: `▲ +${fmtTokens(w.lastDelta)} last turn`, ...(w.lastDelta > toCompact * 0.2 ? { color: 'red' } : { dim: true }) }]
}

/**
 * Line 1: the model first (a narrow terminal's cut never hides it), the agents' chip when there is no room for
 * their line (`agents`: how many), then the context window. Empty when there is nothing to show.
 *
 * Measured to the auto-compact window (picked Dec 3 2026, A1; the window, not its trigger 33k before the end: the
 * user's pick); off or unknown, to the model's window.
 */
export const line1 = (w: Weather, agents: number | null = null): Piece[] => {
  // Loose checks: state from an older version may lack these until session.start fills them.
  const name = w.model == null ? null : fmtModel(w.model)
  const model: Piece[] = name
    ? [
        { text: `◆ ${name}`, color: MODEL_COLOR, bold: true },
        ...(w.effort ? [isCostly(w.effort) ? { text: ` ${w.effort}`, color: WARN, bold: true } : { text: ` ${w.effort}`, color: MODEL_COLOR }] : []),
      ]
    : []
  const chip: Piece[] = agents === null ? [] : [{ text: `${name ? '  ' : ''}⑂ ${agents}`, color: AGENT_COLOR }]
  const head = [...model, ...chip]
  if (w.window === 0) return head

  const known = w.tokens !== null
  const isOff = w.autoCompact === false
  const toCompact = roomOf(w.window, w.compactWindow)
  const pct = known ? percentOf(w.tokens!, toCompact) : 0
  const level = weatherFor(pct, !isOff)
  const bars = sparkline(w.history, toCompact)
  const tail = tailOf(w, toCompact)
  return [
    ...head,
    ...(head.length > 0 ? [{ text: '  │  ', dim: true }] : []),
    { text: `${level.icon} ${level.word}`, color: level.color, bold: true },
    { text: `  ${known ? `${pct}%` : '—%'}`, color: level.color },
    { text: `  ${known ? fmtTokens(w.tokens!) : '—'} / ${fmtTokens(toCompact)}  ` },
    ...(isOff ? [{ text: 'no auto-compact  ', dim: true }] : []),
    ...bars.map(bar => ({ text: bar.ch ?? '', color: bar.color })),
    { text: '·'.repeat(HISTORY - bars.length), dim: true },
    ...(tail.length > 0 ? [{ text: '  ' }, ...tail] : []),
  ]
}
