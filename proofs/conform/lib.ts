// Shared by the conform scripts: counting checks, reading the Lean models' tables.
declare const require: any, process: any, console: any
const fs = require('fs')

let checks = 0
const perRule = new Map<string, number>()
const failures: string[] = []
const known = new Map<string, { n: number; first: string }>()
/**
 * Rules known to break on the real code (left open, or their fix waits for the user): printed as OPEN, not failed.
 * One that no longer breaks fails the script: its row in RESULTS.md is then out of date.
 */
export const knownBroken = (...rules: string[]) => rules.forEach(r => known.set(r, { n: 0, first: '' }))
/** One case: `ok` must hold. The first failures of each rule are kept to print. */
export const check = (rule: string, ok: boolean, detail: () => string) => {
  checks++
  perRule.set(rule, (perRule.get(rule) ?? 0) + 1)
  if (ok) return
  const k = known.get(rule)
  if (k) {
    if (!k.n++) k.first = detail()
  } else if (failures.filter(f => f.startsWith(rule)).length < 3) failures.push(`${rule}: ${detail()}`)
}
/** The lines of one table of lean/Dump.lean, as `inputs → result`. */
export const leanTable = (name: string): Map<string, string> => {
  const out = new Map<string, string>()
  for (const line of fs.readFileSync('.cache/lean-dump.txt', 'utf8').split('\n')) {
    if (!line.startsWith(name + ' ')) continue
    const [ins, res] = line.slice(name.length + 1).split(' = ')
    out.set(ins!, res!)
  }
  return out
}
/** Ends the script: the failures and exit 1, or the count on the last line. */
export const done = () => {
  if (process.env.VERBOSE) console.log('cases by rule: ' + [...perRule].map(([r, n]) => r + ' ' + n).join(' · '))
  for (const [rule, k] of known) {
    if (k.n) console.log(`OPEN ${rule} (${k.n} times): ${k.first}`)
    else failures.push(`${rule}: known to break, but it held in every case: update its row in RESULTS.md`)
  }
  for (const f of failures) console.log('BROKEN ' + f)
  console.log(failures.length ? `${failures.length} rules broken` : `${checks} cases, all hold`)
  process.exit(failures.length ? 1 : 0)
}
/** A seeded random number in 0..1 (mulberry32): the same cases every run. */
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
