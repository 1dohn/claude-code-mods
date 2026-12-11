// The drawing, frame by frame: seeded office days (tests/scenario.ts) on dates with every kind of decor, a night and a
// /clear each, drawn by the REAL code with every frame checked; then drawn again with the drawing caches off (`still`,
// the drawn people: `caches` in gfx/fb.ts), which must give every frame the same. The rule ids (po-21…) came from the
// proofs folder (Dec 2026). Run by draw-*.test.ts.
import { FURNITURE as U } from '../hooks/layout'
import { treeLit } from '../hooks/art/holidays'
import { decorAt } from '../hooks/world'
import { caches } from '../hooks/gfx/fb'
import { scenario, fnv, type Clock } from './scenario'
import { setClock } from '../hooks/world'
import { TEST_CLOCK } from './helpers'

export const CLOCKS: Clock[] = [
  { hour: 12, date: [2026, 12, 24] }, { hour: 18, date: [2026, 10, 25] }, { hour: 7, date: [2027, 2, 6] }, { hour: 10, date: [2026, 6, 1] },
  { hour: 19, date: [2027, 7, 4] }, { hour: 11, date: [2026, 11, 25] }, { hour: 21, date: [2026, 12, 31] }, { hour: 9, date: [2027, 3, 16] },
]

/**
 * One day per clock (seed k + 1 for the k-th of `CLOCKS`), `ticks` long, its first `fresh` ticks drawn again with the
 * caches off (a fresh drawing costs the most); what broke, the first few cases of each rule.
 */
export function drawDays(which: readonly number[], ticks: number, fresh = ticks): { broken: string[]; frames: number; dark: number } {
  const broken: string[] = []
  const check = (rule: string, ok: boolean, detail: () => string) => {
    if (!ok && broken.filter(b => b.startsWith(rule)).length < 3) broken.push(`${rule}: ${detail()}`)
  }
  let frames = 0, dark = 0
  for (const k of which) {
    const seed = k + 1
    const opt = { ticks, seed, clock: CLOCKS[k]!, opening: seed % 2 === 1, encode: false }
    const real: number[] = []
    scenario(opt, t => {
      frames++
      const { fb, texts: ts } = t.full
      const at = `day ${k} tick ${t.i}`
      // po-21: no clip is left set between frames.
      check('po-21', fb.clip === null, () => `${at}: clip ${fb.clip}`)
      // po-20, po-22: the frame is whole (64 × 62), every pixel a 24-bit color or -1 (not drawn).
      let ok = fb.p.length === 64 * 62
      for (let i = 0; i < fb.p.length; i++) if (fb.p[i]! < -1 || fb.p[i]! > 0xffffff) ok = false
      check('po-22', ok, () => `${at}: a pixel that is no color`)
      // po-33, po-49: every letter is one printable ASCII character, inside the frame, on its own background.
      let h = 0x811c9dc5
      for (const c of ts) {
        check('po-49', c.ch.length === 1 && c.ch >= ' ' && c.ch <= '~', () => `${at}: letter ${JSON.stringify(c.ch)}`)
        check('po-33', c.x >= 0 && c.x < 64 && c.row >= 0 && c.row < 31 && Number.isInteger(c.x) && Number.isInteger(c.row), () => `${at}: a letter at ${c.x}, row ${c.row}`)
        // po-32: nothing was drawn over it (it would show through whatever covers it).
        check('po-32', fb.p[c.row * 2 * 64 + c.x] === c.bg && fb.p[(c.row * 2 + 1) * 64 + c.x] === c.bg, () => `${at}: "${c.ch}" at ${c.x}, row ${c.row} shows through`)
        h = fnv(c.ch + c.x + ',' + c.row + ',' + c.fg + ',' + c.bg, h)
      }
      check('po-32', new Set(ts.map(c => c.row * 64 + c.x)).size === ts.length, () => `${at}: two letters in one cell`)
      // po-34: in the dark office only what glows is bright, and only in its own place.
      if (t.sim.dark(t.v)) {
        dark++
        const deco = decorAt(t.v.now)
        const Wn = U.window, R = U.rack
        for (let y = 0; y < 62; y++)
          for (let x = 0; x < 64; x++) {
            const c = fb.p[y * 64 + x]!
            if (c < 0) continue
            const bright = c >> 16 > 101 || ((c >> 8) & 255) > 105 || (c & 255) > 125
            if (!bright) continue
            const kk = y - 22
            const moon = kk >= 0 && kk <= 10 && kk !== 5 && x <= 56 - kk && x >= 52 - kk
            const place =
              (x > Wn.x && x < Wn.x + Wn.w - 1 && y > Wn.y && y < Wn.y + Wn.h - 1) || (x >= R.x && x < R.x + R.w && y >= R.y && y < R.y + R.h) || (y <= 2 && deco.wall === 'garland') ||
              (deco.tree >= 2 && treeLit(x, y)) || (deco.desk === 'xmas' && x >= U.plant.x && x <= U.plant.x + 4 && y >= U.plant.y - 1 && y <= U.plant.y + 3) ||
              (x === U.coffee.x + 4 && y === U.coffee.y + 1) || (x === U.printer.x + 5 && y === U.printer.y + 1) ||
              (y >= U.catNap.y - 4 && y <= U.catNap.y && x >= U.catNap.x && x <= U.catNap.x + 6)
            check('po-34', moon || place, () => `${at}: a bright pixel #${c.toString(16).padStart(6, '0')} at ${x},${y} in the dark`)
          }
      }
      for (let i = 0; i < fb.p.length; i++) h = Math.imul(h ^ fb.p[i]!, 0x01000193)
      real.push(h >>> 0)
    })
    // po-23, po-26, po-29: with the caches off, every frame is the same, pixel for pixel and letter for letter.
    let i = 0, first = -1
    caches.on = false
    try {
      scenario({ ...opt, until: fresh }, t => {
        const { fb, texts: ts } = t.full
        let h = 0x811c9dc5
        for (const c of ts) h = fnv(c.ch + c.x + ',' + c.row + ',' + c.fg + ',' + c.bg, h)
        for (let j = 0; j < fb.p.length; j++) h = Math.imul(h ^ fb.p[j]!, 0x01000193)
        if (first < 0 && h >>> 0 !== real[i]) first = t.i
        i++
      })
    } finally {
      caches.on = true
    }
    check('po-23', first < 0 && i === Math.min(fresh, real.length), () => `day ${k}: the cached frame differs from a fresh drawing at tick ${first}`)
  }
  setClock(TEST_CLOCK)
  return { broken, frames, dark }
}
