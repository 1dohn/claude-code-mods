// Property tests of the world outside: the REAL world.ts / theme.ts on every day 2026-2045 (7 305 days), every hour
// and minute, every pane size. The rule ids (po-1…) came from the proofs folder (Dec 2026). The tables' fingerprints
// below were the Lean models' own answers (proofs/lean, Dec 11 2026), which the code then matched on every case: a
// changed fingerprint means a day's decor, a theme, a holiday date, the sky, the clock's hands or the bottle changed.
import { expect, test } from 'claude-code/testing'

import * as W from '../hooks/world'
import * as T from '../hooks/theme'
import { bottleLeft } from '../hooks/office'
import { clockHands } from '../hooks/art/round11'
import { shapeFor } from '../hooks/pane'
import { fnv } from './scenario'
import { TEST_CLOCK } from './helpers'

const TABLES = { decor: '591ffc1f', themes: 'a29cd268', year: '3ffd939b', sky: 'c568735e', hands: '44d2e791', bottle: 'a0e7bb8d' }

const checker = () => {
  const broken: string[] = []
  return {
    broken,
    check: (rule: string, ok: boolean, detail: () => string) => {
      if (!ok && broken.filter(b => b.startsWith(rule)).length < 3) broken.push(`${rule}: ${detail()}`)
    },
  }
}
const b = (x: boolean) => (x ? '1' : '0')
const n = (x: unknown) => (x === null || x === undefined ? '-' : String(x))
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SKY = ['morning', 'day', 'sunset', 'night']

test('every day 2026-2045: the decor, the board, the holidays, the rain', { timeoutMs: 60_000 }, () => {
  const { check, broken } = checker()
  let decor = 0x811c9dc5, themes = 0x811c9dc5, year = 0x811c9dc5
  let days = 0, run = 0
  const sig = new Map<number, string>()
  const stepDays = new Set<number>()
  for (let y = 2026; y <= 2045; y++) {
    const [em, ed] = W.easter(y)
    year = fnv(`${y}=${em}/${ed} ${W.thanksgiving(y)}\n`, year)
    // po-5: Easter is a Sunday in March or April; Thanksgiving the fourth Thursday of November.
    check('po-5', (em === 3 || em === 4) && new Date(y, em - 1, ed).getDay() === 0, () => `${y}: Easter ${em}/${ed}`)
    const tg = W.thanksgiving(y)
    check('po-5', new Date(y, 10, tg).getDay() === 4 && tg >= 22 && tg <= 28, () => `${y}: Thanksgiving Nov ${tg}`)
    for (let m = 1; m <= 12; m++) {
      const last = new Date(y, m, 0).getDate()
      for (let d = 1; d <= last; d++) {
        days++
        const key = `${y} ${m} ${d}`
        const t = W.dayNo(y, m, d)
        // The decor at noon and in the evening (July 4th's fireworks go by the hour).
        W.setClock({ date: [y, m, d], hour: 12 })
        const noon = W.decorAt(0)
        const board = T.boardTheme(0), next = T.nextTheme(0), atNoon = T.themesAt(0)
        const isRainy = W.rainyDay(0)
        W.setClock({ date: [y, m, d], hour: 20 })
        const eve = W.decorAt(0)
        // po-1: every field of the decor, every day, as approved.
        decor = fnv(`${key}=${[n(noon.holiday), n(noon.wall), n(noon.desk), n(noon.window), n(eve.window), noon.tree, noon.gifts, b(noon.wreath), n(noon.hats), b(noon.eggs), n(noon.floor), b(noon.snowy)].join('|')}\n`, decor)
        check('po-1', noon.stockings === noon.wreath && noon.poinsettia === noon.wreath, () => `${key}: the wreath, stockings and poinsettia differ`)
        // po-2: the board names the holiday the wall is dressed for.
        const ths = T.themesOn(y, m, d)
        const dayTheme = ths.find(x => x.holiday !== 'christmas')
        const xmas = ths.filter(x => x.holiday === 'christmas')
        check('po-2', noon.holiday === (dayTheme?.holiday ?? xmas[0]?.holiday ?? null), () => `${key}: the wall says ${noon.holiday}, the board ${ths.map(x => x.holiday)}`)
        check('po-2', atNoon.length === ths.length, () => `${key}: themesAt differs from themesOn`)
        themes = fnv(`${key}=${ths.map(x => `${x.holiday}:${x.from}:${x.to}:${T.dayOf(x)}:${x.next?.on ?? 0}`).join(';')}\n`, themes)
        // po-19: at most two a day, one Christmas at most, and it comes last.
        check('po-19', ths.length <= 2 && xmas.length <= 1 && (xmas.length === 0 || ths[ths.length - 1]!.holiday === 'christmas'), () => `${key}: ${ths.map(x => x.holiday)}`)
        // po-15: a day number names its own date again.
        check('po-15', T.dayWords(t) === MON[m - 1] + ' ' + d && T.dayWords(t, true) === m + '/' + d && Number.isInteger(t), () => `${key}: day ${t} reads ${T.dayWords(t)}`)
        // po-16: a holiday on its decor days is never counted backwards, but Tết (its decor stays a week).
        for (const th of ths) {
          const left = T.dayOf(th) - th.today
          check('po-16', left >= 0 || th.holiday === 'tet' || th.holiday === 'christmas', () => `${key}: ${th.holiday} is ${-left} days gone`)
          check('po-16', /^(in \d+ days|tomorrow|today!|Happy .+!)$/.test(T.countOf(th)) && (T.countOf(th).startsWith('in ') ? left > 1 : true), () => `${key}: "${T.countOf(th)}" with ${left} days left`)
        }
        // po-17: a next holiday always exists, a day to a year ahead; "Next up" exactly when nothing is on.
        const showsNext = board?.[0]?.text === 'Next up'
        check('po-17', next !== null && (!showsNext || (next.inDays >= 1 && next.inDays <= 366)), () => `${key}: next ${next?.holiday} in ${next?.inDays} days`)
        check('po-17', showsNext === (ths.filter(x => !(x.holiday === 'christmas' && T.dayOf(x) < x.today)).length === 0), () => `${key}: "Next up" with ${ths.map(x => x.holiday)} on`)
        // po-18: the board gets 3 or 4 rows of at most 14 letters, none empty.
        check('po-18', board !== null && board.length >= 3 && board.length <= 4 && board.every(l => l.text.length >= 1 && l.text.length <= 14 && /^#[0-9a-f]{6}$/.test(l.ink)), () => `${key}: ${JSON.stringify(board)}`)
        // po-37: gifts 0..4, the tree 0..3; gifts only under a decorated tree.
        check('po-37', [0, 1, 2, 3, 4].includes(noon.gifts) && [0, 1, 2, 3].includes(noon.tree) && (noon.gifts === 0 || noon.tree === 3), () => `${key}: ${noon.gifts} gifts, tree ${noon.tree}`)
        const season = xmas[0]
        if (season) {
          sig.set(t, [noon.tree, b(noon.wreath), b(noon.snowy), n(noon.hats === 'santa'), b(m === 11 ? noon.wall !== null : true)].join())
          if (season.next) stepDays.add(season.next.on)
        }
        // po-7: never 4 rainy days in a row; po-9: `rainyDay` is `rainyOn`.
        check('po-9', isRainy === W.rainyOn(y, m, d), () => `${key}: rainyDay and rainyOn differ`)
        run = isRainy ? run + 1 : 0
        check('po-7', run <= 3, () => `${key}: the ${run}th rainy day in a row`)
      }
    }
  }
  // po-3: from Nov 2 to Dec 24, what Christmas has up changes on a day exactly when the board named it the next step.
  for (const [t, s] of sig) {
    const before = sig.get(t - 1)
    const d = new Date(t * 86_400_000)
    const inBuildUp = (d.getUTCMonth() === 10 && d.getUTCDate() >= 2) || (d.getUTCMonth() === 11 && d.getUTCDate() <= 24)
    if (before !== undefined && inBuildUp) check('po-3', (before !== s) === stepDays.has(t), () => `${d.toISOString().slice(0, 10)}: the decor ${before !== s ? 'changes' : 'stays'}`)
  }
  W.setClock(TEST_CLOCK)
  expect(days).toBe(7305)
  expect(broken).toEqual([])
  const hex = (h: number) => h.toString(16).padStart(8, '0')
  expect({ decor: hex(decor), themes: hex(themes), year: hex(year) }).toEqual({ decor: TABLES.decor, themes: TABLES.themes, year: TABLES.year })
})

test('every hour and minute: the sky, lunch, the clock; the bottle by tenths; the pane at every size', () => {
  const { check, broken } = checker()
  let sky = 0x811c9dc5, hands = 0x811c9dc5, bottle = 0x811c9dc5
  for (let h = 0; h < 24; h++) {
    W.setClock({ hour: h, date: [2026, 6, 1] })
    sky = fnv(`${h}=${SKY.indexOf(W.skyAt(0))}\n`, sky)
    // po-10: the window by the hour (6–10 morning, 10–17 day, 17–20 sunset, else night); lunch at 12 only.
    const want = h >= 6 && h < 10 ? 'morning' : h >= 10 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'sunset' : 'night'
    check('po-10', W.skyAt(0) === want && W.lunchAt(0) === (h === 12), () => `hour ${h}: ${W.skyAt(0)}`)
    for (let mi = 0; mi < 60; mi++) {
      const [hh, mh] = clockHands(h, mi)
      hands = fnv(`${h} ${mi}=${hh} ${mh}\n`, hands)
      W.setClock({ hour: h, minute: mi })
      check('po-10', W.minuteAt(0) === mi && W.hourAt(0) === h, () => `${h}:${mi} pinned reads ${W.hourAt(0)}:${W.minuteAt(0)}`)
    }
  }
  W.setClock(TEST_CLOCK)
  // po-38: 0..4 rows of water, never rising as more is used, by tenths from -50% to 250%.
  for (let u = 0; u <= 100; u++) bottle = fnv(`${u}=${bottleLeft(u)}\n`, bottle)
  for (let u = -500; u <= 2500; u++) {
    const now = bottleLeft(u / 10)
    check('po-38', [0, 1, 2, 3, 4].includes(now) && now <= bottleLeft((u - 1) / 10), () => `bottleLeft(${u / 10}) = ${now}`)
  }
  // po-42, po-43: the pane's shape, for every size up to 300 × 120: the office and its list fit.
  for (let cols = 1; cols <= 300; cols++)
    for (let rows = 1; rows <= 120; rows++) {
      const s = shapeFor('terminal', cols, rows)
      if (!s) continue
      if (s.kind === 'big') check('po-43', cols >= 64 && s.rows + s.skip <= 31 && s.rows >= 1 && s.rows < rows, () => `${cols} × ${rows}: ${JSON.stringify(s)}`)
      else {
        const beside = s.beside ? cols - s.cols : cols
        check('po-43', s.cols >= 32 && s.cols <= 64 && s.cols <= cols && s.rows >= 8 && s.rows <= 16 && s.rows <= rows && (s.beside ? beside >= 36 : rows - s.rows >= 2), () => `${cols} × ${rows}: ${JSON.stringify(s)}`)
      }
    }
  check('po-42', shapeFor('web', 200, 60) === null && shapeFor('terminal', 31, 60) === null && shapeFor('terminal', 200, 7) === null, () => 'a shape where none fits')
  expect(broken).toEqual([])
  const hex = (h: number) => h.toString(16).padStart(8, '0')
  expect({ sky: hex(sky), hands: hex(hands), bottle: hex(bottle) }).toEqual({ sky: TABLES.sky, hands: TABLES.hands, bottle: TABLES.bottle })
})
