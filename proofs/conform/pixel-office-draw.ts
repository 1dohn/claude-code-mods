// pixel-office, the drawing: seeded office days (tests/scenario.ts, 6 days on 6 dates, a night and a /clear each)
// drawn by the REAL code, every frame checked; and the same days drawn by a copy with the two drawing caches
// switched off (`still`, the drawn people: .cache/nocache, made by run.sh): every frame must be the same.
import { scenario, fnv, type Clock } from '../../pixel-office/tests/scenario'
import { scenario as plain } from '../.cache/nocache/tests/scenario'
import { FURNITURE as U } from '../../pixel-office/hooks/layout'
import { treeLit } from '../../pixel-office/hooks/art/holidays'
import { decorAt } from '../../pixel-office/hooks/world'
import { check, done } from './lib'
declare const console: any

const TICKS = 3000
const CLOCKS: Clock[] = [
  { hour: 12, date: [2026, 12, 24] }, { hour: 18, date: [2026, 10, 25] }, { hour: 7, date: [2027, 2, 6] }, { hour: 10, date: [2026, 6, 1] },
  { hour: 19, date: [2027, 7, 4] }, { hour: 11, date: [2026, 11, 25] }, { hour: 21, date: [2026, 12, 31] }, { hour: 9, date: [2027, 3, 16] },
]
let frames = 0, darkFrames = 0, texts = 0
for (let seed = 1; seed <= CLOCKS.length; seed++) {
  const opt = { ticks: TICKS, seed, clock: CLOCKS[seed - 1], opening: seed % 2 === 1 }
  const real: number[] = []
  scenario(opt, t => {
    frames++
    const { fb, texts: ts } = t.full
    const at = `seed ${seed} tick ${t.i}`
    // po-21: no clip is left set between frames.
    check('po-21', fb.clip === null, () => `${at}: clip ${fb.clip}`)
    // po-22: every pixel is a 24-bit color, or -1 (not drawn). po-20: the frame is whole (64 × 62).
    let ok = fb.p.length === 64 * 62
    for (let i = 0; i < fb.p.length; i++) if (fb.p[i]! < -1 || fb.p[i]! > 0xffffff) ok = false
    check('po-22', ok, () => `${at}: a pixel that is no color`)
    // po-33, po-49: every letter is one printable ASCII character, inside the frame, on its own background.
    for (const c of ts) {
      texts++
      check('po-49', c.ch.length === 1 && c.ch >= ' ' && c.ch <= '~', () => `${at}: letter ${JSON.stringify(c.ch)}`)
      check('po-33', c.x >= 0 && c.x < 64 && c.row >= 0 && c.row < 31 && Number.isInteger(c.x) && Number.isInteger(c.row), () => `${at}: a letter at ${c.x}, row ${c.row}`)
      // po-32: nothing was drawn over it (it would show through whatever covers it).
      check('po-32', fb.p[c.row * 2 * 64 + c.x] === c.bg && fb.p[(c.row * 2 + 1) * 64 + c.x] === c.bg, () => `${at}: "${c.ch}" at ${c.x}, row ${c.row} shows through`)
    }
    const twice = new Set(ts.map(c => c.row * 64 + c.x))
    check('po-32', twice.size === ts.length, () => `${at}: two letters in one cell`)
    // po-34: in the dark office only what glows is bright, and only in its own place.
    if (t.sim.dark(t.v)) {
      darkFrames++
      const deco = decorAt(t.v.now)
      const W = U.window, R = U.rack
      for (let y = 0; y < 62; y++)
        for (let x = 0; x < 64; x++) {
          const c = fb.p[y * 64 + x]!
          if (c < 0) continue
          const bright = (c >> 16) > 101 || ((c >> 8) & 255) > 105 || (c & 255) > 125
          if (!bright) continue
          const k = y - 22
          const moon = k >= 0 && k <= 10 && k !== 5 && x <= 56 - k && x >= 52 - k
          const place =
            (x > W.x && x < W.x + W.w - 1 && y > W.y && y < W.y + W.h - 1) || (x >= R.x && x < R.x + R.w && y >= R.y && y < R.y + R.h) || (y <= 2 && deco.wall === 'garland') ||
            (deco.tree >= 2 && treeLit(x, y)) || (deco.desk === 'xmas' && x >= U.plant.x && x <= U.plant.x + 4 && y >= U.plant.y - 1 && y <= U.plant.y + 3) ||
            (x === U.coffee.x + 4 && y === U.coffee.y + 1) || (x === U.printer.x + 5 && y === U.printer.y + 1) ||
            (y >= U.catNap.y - 4 && y <= U.catNap.y && x >= U.catNap.x && x <= U.catNap.x + 6)
          check('po-34', moon || place, () => `${at}: a bright pixel #${c.toString(16).padStart(6, '0')} at ${x},${y} in the dark`)
        }
    }
    real.push(fnv(t.cam, fnv(t.cells)))
  })
  // po-23, po-26, po-29: with the caches off, every frame is the same, pixel for pixel and letter for letter.
  let k = 0, first = -1
  plain(opt, t => {
    if (first < 0 && fnv(t.cam, fnv(t.cells)) !== real[k]) first = t.i
    k++
  })
  check('po-23', first < 0 && k === real.length, () => `seed ${seed}: the cached frame differs from a fresh drawing at tick ${first}`)
}
console.log(`${frames} frames (${darkFrames} of the dark office), ${texts} letters; ${CLOCKS.length} days drawn again with the caches off`)
done()
