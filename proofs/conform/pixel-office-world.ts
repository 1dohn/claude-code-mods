// pixel-office, the world outside: the REAL world.ts / theme.ts on every day 2026-2045 (7 305 days), against the
// Lean model's table (lean/Proofs/World.lean) and against the rules themselves. Run by proofs/run.sh.
import * as W from '../../pixel-office/hooks/world'
import * as T from '../../pixel-office/hooks/theme'
import { bottleLeft } from '../../pixel-office/hooks/office'
import { clockHands } from '../../pixel-office/hooks/art/round11'
import { shapeFor } from '../../pixel-office/hooks/pane'
import { check, done, leanTable } from './lib'
declare const console: any

const b = (x: boolean) => (x ? '1' : '0')
const n = (x: unknown) => (x === null || x === undefined ? '-' : String(x))
const decorM = leanTable('decor'), themesM = leanTable('themes'), yearM = leanTable('year')
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
let days = 0, rainy = 0, run = 0, longest = 0
const sig = new Map<number, string>()
const stepDays = new Set<number>()
const nextSeen = new Set<string>()
const SKY = ['morning', 'day', 'sunset', 'night']

for (let y = 2026; y <= 2045; y++) {
  const [em, ed] = W.easter(y)
  check('po-5', yearM.get(String(y)) === `${em}/${ed} ${W.thanksgiving(y)}`, () => `${y}: Easter ${em}/${ed}, Thanksgiving ${W.thanksgiving(y)}; the model says ${yearM.get(String(y))}`)
  for (let m = 1; m <= 12; m++) {
    const last = new Date(y, m, 0).getDate()
    for (let d = 1; d <= last; d++) {
      days++
      const key = `${y} ${m} ${d}`
      const t = W.dayNo(y, m, d)
      // The decor, at noon and in the evening (July 4th's fireworks go by the hour).
      W.setClock({ date: [y, m, d], hour: 12 })
      const noon = W.decorAt(0)
      const board = T.boardTheme(0), next = T.nextTheme(0), themes = T.themesAt(0)
      const isRainy = W.rainyDay(0)
      W.setClock({ date: [y, m, d], hour: 20 })
      const eve = W.decorAt(0)
      const got = [n(noon.holiday), n(noon.wall), n(noon.desk), n(noon.window), n(eve.window), noon.tree, noon.gifts, b(noon.wreath), n(noon.hats), b(noon.eggs), n(noon.floor), b(noon.snowy)].join('|')
      // po-1: the real decor = the model's, every field, every day.
      check('po-1', got === decorM.get(key), () => `${key}: ${got}; the model says ${decorM.get(key)}`)
      check('po-1', noon.stockings === noon.wreath && noon.poinsettia === noon.wreath, () => `${key}: the wreath, stockings and poinsettia differ`)
      // po-2: the board names the holiday the wall is dressed for.
      const ths = T.themesOn(y, m, d)
      const dayTheme = ths.find(x => x.holiday !== 'christmas')
      const xmas = ths.filter(x => x.holiday === 'christmas')
      check('po-2', noon.holiday === (dayTheme?.holiday ?? xmas[0]?.holiday ?? null), () => `${key}: the wall says ${noon.holiday}, the board ${ths.map(x => x.holiday)}`)
      check('po-2', themes.length === ths.length, () => `${key}: themesAt differs from themesOn`)
      // The themes = the model's (first and last day, the holiday's own day, Christmas's next step).
      const gotT = ths.map(x => `${x.holiday}:${x.from}:${x.to}:${T.dayOf(x)}:${x.next?.on ?? 0}`).join(';')
      check('po-2', gotT === themesM.get(key), () => `${key}: ${gotT}; the model says ${themesM.get(key)}`)
      // po-19: at most two a day, one Christmas at most, and it comes last.
      check('po-19', ths.length <= 2 && xmas.length <= 1 && (xmas.length === 0 || ths[ths.length - 1]!.holiday === 'christmas'), () => `${key}: ${ths.map(x => x.holiday)}`)
      // po-15: a day number names its own date again.
      check('po-15', T.dayWords(t) === MON[m - 1] + ' ' + d && T.dayWords(t, true) === m + '/' + d && Number.isInteger(t), () => `${key}: day ${t} reads ${T.dayWords(t)}`)
      // po-16: a holiday on its decor days is never counted backwards, but Tết (its decor stays a week).
      for (const th of ths) {
        const left = T.dayOf(th) - th.today
        const isOver = th.holiday === 'christmas' && left < 0
        check('po-16', left >= 0 || th.holiday === 'tet' || isOver, () => `${key}: ${th.holiday} is ${-left} days gone`)
        check('po-16', /^(in \d+ days|tomorrow|today!|Happy .+!)$/.test(T.countOf(th)) && (T.countOf(th).startsWith('in ') ? left > 1 : true), () => `${key}: "${T.countOf(th)}" with ${left} days left`)
      }
      // po-17: a next holiday always exists, at least a day ahead, at most a year.
      // (Asked only when nothing is on: on a holiday's own decor days `nextTheme` can name that same holiday.)
      const showsNext = board?.[0]?.text === 'Next up'
      check('po-17', next !== null && (!showsNext || (next.inDays >= 1 && next.inDays <= 366)), () => `${key}: next ${next?.holiday} in ${next?.inDays} days`)
      check('po-17', showsNext === (ths.filter(x => !(x.holiday === 'christmas' && T.dayOf(x) < x.today)).length === 0), () => `${key}: "Next up" with ${ths.map(x => x.holiday)} on`)
      if (showsNext && next) nextSeen.add(next.holiday)
      // po-18: the board gets 3 or 4 rows of at most 14 letters, none empty.
      check('po-18', board !== null && board.length >= 3 && board.length <= 4 && board.every(l => l.text.length >= 1 && l.text.length <= 14 && /^#[0-9a-f]{6}$/.test(l.ink)), () => `${key}: ${JSON.stringify(board)}`)
      // po-37: gifts 0..4, the tree 0..3; gifts only under a decorated tree.
      check('po-37', [0, 1, 2, 3, 4].includes(noon.gifts) && [0, 1, 2, 3].includes(noon.tree) && (noon.gifts === 0 || noon.tree === 3), () => `${key}: ${noon.gifts} gifts, tree ${noon.tree}`)
      // po-3: what Christmas has up, for the step check below.
      const season = xmas[0]
      if (season) {
        sig.set(t, [noon.tree, b(noon.wreath), b(noon.snowy), n(noon.hats === 'santa'), b(m === 11 ? noon.wall !== null : true)].join())
        if (season.next) stepDays.add(season.next.on)
      }
      // po-7: never 4 rainy days in a row (and po-9's first half: `rainyDay` is `rainyOn`).
      check('po-9', isRainy === W.rainyOn(y, m, d), () => `${key}: rainyDay and rainyOn differ`)
      run = isRainy ? run + 1 : 0
      longest = Math.max(longest, run)
      if (isRainy) rainy++
      check('po-7', run <= 3, () => `${key}: the ${run}th rainy day in a row`)
    }
  }
}
check('po-1', days === 7305 && decorM.size === 7305, () => `${days} days, ${decorM.size} in the model`)
// po-3: from Nov 2 to Dec 24, what Christmas has up changes on a day ⇔ the board named that day as the next step.
for (const [t, s] of sig) {
  const before = sig.get(t - 1)
  const d = new Date(t * 86_400_000)
  const inBuildUp = (d.getUTCMonth() === 10 && d.getUTCDate() >= 2) || (d.getUTCMonth() === 11 && d.getUTCDate() <= 24)
  if (before !== undefined && inBuildUp) check('po-3', (before !== s) === stepDays.has(t), () => `${d.toISOString().slice(0, 10)}: the decor ${before !== s ? 'changes' : 'stays'}, the board ${stepDays.has(t) ? 'named' : 'did not name'} this day`)
}
console.log(`po-17: "Next up" named ${nextSeen.size} different holidays`)
console.log(`po-8: ${rainy} rainy days of ${days} (one in ${(days / rainy).toFixed(1)}), ${longest} in a row at most`)

// po-10: the sky by the hour = the model; lunch at 12 only. po-11: the hands = the model, all 1 440 minutes.
const skyM = leanTable('sky'), handsM = leanTable('hands'), bottleM = leanTable('bottle')
for (let h = 0; h < 24; h++) {
  W.setClock({ hour: h, date: [2026, 6, 1] })
  check('po-10', String(SKY.indexOf(W.skyAt(0))) === skyM.get(String(h)) && W.lunchAt(0) === (h === 12), () => `hour ${h}: ${W.skyAt(0)}`)
  for (let mi = 0; mi < 60; mi++) {
    const [hh, mh] = clockHands(h, mi)
    check('po-11', `${hh} ${mh}` === handsM.get(`${h} ${mi}`), () => `${h}:${mi}: hands ${hh} ${mh}; the model says ${handsM.get(`${h} ${mi}`)}`)
    W.setClock({ hour: h, minute: mi })
    check('po-10', W.minuteAt(0) === mi && W.hourAt(0) === h, () => `${h}:${mi} pinned reads ${W.hourAt(0)}:${W.minuteAt(0)}`)
  }
}
// po-38: the bottle = the model on whole percents; 0..4 and never rising, by tenths from -50 to 250.
for (let u = 0; u <= 100; u++) check('po-38', String(bottleLeft(u)) === bottleM.get(String(u)), () => `bottleLeft(${u}) = ${bottleLeft(u)}; the model says ${bottleM.get(String(u))}`)
for (let u = -500; u <= 2500; u++) {
  const now = bottleLeft(u / 10)
  check('po-38', [0, 1, 2, 3, 4].includes(now) && now <= bottleLeft((u - 1) / 10), () => `bottleLeft(${u / 10}) = ${now}`)
}

// po-42..44, po-50, po-51: the pane's shape, for every size up to 300 × 120.
{
  let smaller = '', shortList = '', topCut = ''
  for (let cols = 1; cols <= 300; cols++)
    for (let rows = 1; rows <= 120; rows++) {
      const s = shapeFor('terminal', cols, rows)
      if (!s) continue
      if (s.kind === 'big') {
        // po-43: the office and its list fit the pane.
        check('po-43', cols >= 64 && s.rows + s.skip <= 31 && s.rows >= 1 && s.rows < rows, () => `${cols} × ${rows}: ${JSON.stringify(s)}`)
        if (rows - s.rows < 2 && !shortList) shortList = `${cols} × ${rows}: the list gets ${rows - s.rows} row`
        if (s.skip > 0 && !topCut) topCut = `${cols} × ${rows}: the top row is left off (${s.rows} of 31 rows shown)`
      } else {
        const beside = s.beside ? cols - s.cols : cols
        check('po-43', s.cols >= 32 && s.cols <= 64 && s.cols <= cols && s.rows >= 8 && s.rows <= 16 && s.rows <= rows && (s.beside ? beside >= 36 : rows - s.rows >= 2), () => `${cols} × ${rows}: ${JSON.stringify(s)}`)
      }
      // po-44: one column more never shows less of the office.
      const wider = shapeFor('terminal', cols + 1, rows)
      const area = (x: typeof s | null) => (!x ? 0 : x.kind === 'big' ? 64 * x.rows : x.cols * x.rows)
      if (area(wider) < area(s) && !smaller) smaller = `${cols} × ${rows} shows ${area(s)} cells of the office, ${cols + 1} × ${rows} shows ${area(wider)}`
    }
  check('po-42', shapeFor('web', 200, 60) === null && shapeFor('terminal', 31, 60) === null && shapeFor('terminal', 200, 7) === null, () => 'a shape where none fits')
  console.log('po-44: ' + (smaller || 'a wider pane never shows less'))
  console.log('po-51: ' + (shortList || 'the list always keeps 2 rows'))
  console.log('po-50: ' + (topCut || 'the top row is never left off'))
}
done()
