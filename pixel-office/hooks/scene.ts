// The big office, as designed in the plan artifact: 64 × 62 pixels = 64 columns
// × 31 rows, three rows of desks, people walking in through the front door, the
// staff's break corner. Pure drawing of what BigSim says.

import type { Role, Sec } from '../types'
import { still, Scene } from './gfx/fb'
import { board, boardWords, themeWords, type BoardItem } from './art/board'
import { iconBubble, textBubble, thinkBubble } from './art/bubbles'
import {
  bossChair, cabinet, coffeeMachine, desk, deskPhone, door, globe, monitor, nameplate, officeChair, plant, plate, rack, room, typewriter,
  waterCooler,
} from './art/furniture'
import { LOOK, secLook, type Look } from './art/looks'
import { P } from './art/palette'
import { drawPerson, workFx, type Arms, type Face } from './art/people'
import { bottleLeft, NAME, ROLES, type Tone, type View } from './office'
import { agentOf, isRole, secActor, type BigSim } from './walk'
import { decorAt, DESK_KIND, DESK_OWNER, hourAt, minuteAt, rainyDay, remote, skyAt } from './world'
import { bottle, catEyes, catHat, clockAt, clockHands, cups, pages, rainPane, slice, sparkle, sunPatch, sweat, umbrellas } from './art/round11'
import { cake, callScreen, cat, confetti, doodle, gardenArt, holdNotes, parcel, plane, printer, skyPane, starFrame, testLamp } from './art/extras'
import { deskDecor, plantCorner, sillSnow, stockings, treeLit, wallDecor, windowFx, wreath } from './art/holidays'
import { boardTheme } from './theme'
import { lightsOff } from './art/night'
import { C } from './gfx/color'
import { HOME, managerFree, meeting, SUP, type ActKind, type Icon, type Who } from './life'
import { isUrgent, isWork } from './moods'
import {
  among, BIG_COLS, BIG_ROWS, BOSS_BUBBLE, DEPTH, DESK_SPOTS, DESKS, FRONT_DESK, FURNITURE, IT_BUBBLE_X, NAME_AT, PATROL_SPOTS, REPORT_SPOTS, SIGN_AT, SPOTS,
  WAIT_SPOTS,
  type SpotId,
} from './layout'

// Writing the reply: the Manager dictates (the Typist types it, with the words).
const MANAGER_ARMS: Record<string, Arms> = { idle: 'sleep', think: 'chin', write: 'talk', work: 'mug', permission: 'raise', ask: 'raise', done: 'mug', stopped: 'down', hold: 'phone' }
const MANAGER_BUBBLE: Record<string, [string, Tone]> = {
  permission: ['Your OK?', 'warn'], ask: ['Question?', 'warn'], done: ['Done!', 'good'],
  stopped: ['Stopped', 'bad'], hold: ['On hold', 'bad'], plan: ['Planning', ''],
}
/** How someone on a break holds their arms. */
const BREAK_ARMS: Record<ActKind, Arms> = {
  sip: 'mug', mug: 'mug', phone: 'phone', game: 'type', coffee: 'mug', plant: 'water', chat: 'talk', visit: 'talk', host: 'talk',
  stretch: 'stretch', report: 'talk', tick: 'point', own: 'type', huddle: 'talk', ship: 'down', eat: 'eat', garden: 'water', hello: 'raise',
}
/** Round 11's numbers: a cup per 10 s of thinking (80 ticks), 4 cups and 6 pages at most, the sparkle's 2.5 s. */
const CUP_TICKS = 80
const CUPS_MOST = 4
const PAGES_MOST = 6
const SPARKLE_MS = 2500
/** The test lamp (approved round 6): a shell command that runs tests. */
const TESTS = /\b(test|tests|pytest|vitest|jest|spec|check)\b/
/** Own work at the station (approved round 4): files in hand, the rack's keys, sorting the mail, the keys at the desk. */
const OWN_ARMS: Record<Role, Arms> = { archivist: 'folder', it: 'type', courier: 'tidy', typist: 'type', researcher: 'type', planner: 'type', librarian: 'type' }
/** What each station does, on its brass sign (approved: "Signs only"); a front desk an agent sits at says AGENT. */
const SIGN: Record<Role, string> = { archivist: 'FILES', it: 'BASH', courier: 'MAIL', typist: 'EDIT', researcher: 'WEB', planner: 'PLAN', librarian: 'SKILL' }
/** The front desks' signs (approved round 6): the plant corner has none; the call desk shows the caller's. */
const DESK_SIGN = { staff: 'PLAN', call: 'CALL', agent: 'AGENT' } as const
/** How each worker holds their arms on a job. */
const WORK_ARMS: Partial<Record<Role, Arms>> = { typist: 'type', it: 'type', researcher: 'type', planner: 'type', librarian: 'folder' }

/**
 * The walk step (approved round 5): one step per frame drawn, at 8 frames a second (fullscreen) and at 4 (above the
 * prompt, every other tick): a stroll steps every 2 ticks, hurrying every tick (at 4 a second: foot, foot). The old
 * steps went by distance or the tick, so hurrying legs froze above the prompt and strollers limped.
 */
export const walkStep = (a: { speed: number; walked: number }): number => (a.speed >= 2.5 ? a.walked : a.walked >> 1)

/** The kinds of break where two talk to each other. */
const CHATS: readonly ActKind[] = ['chat', 'visit', 'host']

/** The text row of a bubble over someone whose feet are on pixel row `feet`. */
const bubbleRow = (feet: number) => Math.max(1, Math.floor((feet - 17) / 2))

/**
 * The whole office at frame `f` (4 a second) and tick `tick` (8 a second, for walking legs). `into`: a Scene from an
 * earlier call, drawn over (the pane keeps one, so a frame makes no new picture; its last frame is gone then).
 */
export function renderBig(v: View, sim: BigSim, f: number, tick: number, viewing?: string, into?: Scene): Scene {
  const sc = into ?? new Scene(BIG_COLS, BIG_ROWS * 2)
  if (into) into.reset()
  const fb = sc.fb
  const F = v.frozen ? 3 : f
  const draws: [number, () => void][] = []
  const at = (key: number, fn: () => void) => draws.push([key, fn])
  const busy = (r: Role) => v.workers[r]?.state === 'work'
  const life = sim.life
  const hereAt = (spot: SpotId) => {
    for (const a of sim.actors.values()) if (a.dest === spot && a.arrivedAt >= 0 && !a.leaving) return true
    return false
  }
  /** Taking turns to talk (approved round 5): chat partners swap every 2 s, huddlers too; a report or dictating just talks. */
  const talkOf = (id: Who): 'speak' | 'listen' => {
    const act = life.acts.get(id)
    const slot = sim.tick >> 4
    if (act?.partner && CHATS.includes(act.kind)) return (slot % 2 === 0) === id < act.partner ? 'speak' : 'listen'
    if (act?.kind === 'huddle') {
      const hs = ROLES.filter(r => life.acts.get(r)?.kind === 'huddle')
      return hs.length > 1 ? (hs[slot % hs.length] === id ? 'speak' : 'listen') : slot % 2 ? 'listen' : 'speak'
    }
    return 'speak'
  }
  /** Talking at rest, they turn to whoever they talk to (approved round 5): each other, or the Manager at the desk. */
  const faceTo = (id: Who, dest: SpotId, px: number): Face => {
    const act = life.acts.get(id)
    if (!act) return 'down'
    if ((act.kind === 'report' || act.kind === 'huddle') && among(REPORT_SPOTS, dest)) return px < SPOTS.chair.x ? 'right' : 'left'
    if (!act.partner || !CHATS.includes(act.kind)) return 'down'
    const m = sim.actors.get(act.partner)
    if (!m || m.arrivedAt < 0) return 'down'
    const mx = sim.at(m)[0]
    return mx > px ? 'right' : mx < px ? 'left' : 'down'
  }
  /** The Courier on the desk phone (set below, drawn with the desk). */
  let onCall = false

  // (`still`: art that never changes is drawn once, then copied.)
  const U = FURNITURE
  still(fb, 'room', room)
  const deco = decorAt(v.now)
  // The window's sky by the time of day (approved round 6); night after 10 idle minutes still wins. A rainy day
  // (approved round 11): by the date, never at night; a holiday's window (snow, fireworks, the rainbow) wins.
  const sky = v.night ? 'night' : skyAt(v.now)
  const rainy = sky !== 'night' && !deco.window && rainyDay(v.now)
  // Sunlight on the floor by the window (approved round 11), under the furniture and the people: none in the rain.
  if (sky !== 'night' && !rainy) sunPatch(fb, MOON_AT, sky)
  const open = sim.doorOpen()
  still(fb, 'door ' + open, f => door(f, U.door.x, U.door.y, U.door.w, U.door.h, open))
  // Holiday decorations (approved rounds 6 and 7): along the top of the wall, never over the frame, the rack, the
  // window or the clock's round face; a wreath on the closed door; holiday hats on everyone but the Janitor.
  const fr = U.frame
  if (deco.wall)
    wallDecor(
      fb, deco.wall, F, x => (x >= fr.x - 1 && x <= fr.x + fr.w) || (x >= U.rack.x && x < U.rack.x + U.rack.w) || x >= U.window.x - 1,
      [U.board.x, U.board.x + U.board.w - 1], U.lanterns,
      (x, y) => y >= U.clock.y && x >= U.clock.x && x <= U.clock.x + 4 && !(y === U.clock.y && (x === U.clock.x || x === U.clock.x + 4)),
    )
  if (deco.wreath && !open) wreath(fb, U.wreath.x, U.wreath.y)
  const hat = deco.hats ?? undefined
  /** A picture bubble sits above a holiday hat, not on it (round 9). */
  const lift = hat === 'party' ? 3 : hat ? 2 : 0
  // The wall clock tells the time (approved round 11).
  const hour = hourAt(v.now)
  const minute = minuteAt(v.now)
  still(fb, 'clock ' + clockHands(hour, minute).join(' '), g => clockAt(g, U.clock.x, U.clock.y, hour, minute))
  // Employee of the month (approved round 6): whoever had the most jobs since the office opened.
  let star: Role | null = null
  for (const r of ROLES) if ((life.jobCount.get(r) ?? 0) > (star ? (life.jobCount.get(star) ?? 0) : 0)) star = r
  // (The corner twinkles but one frame pair in four: `starFrame` reads `(f >> 1) % 4`.)
  const twinkle = (F >> 1) % 4 === 3 ? 6 : 0
  still(fb, 'frame ' + star + ' ' + twinkle, g =>
    starFrame(g, fr.x, fr.y, twinkle, star ? h => drawPerson(h, fr.x, fr.y + 1, LOOK[star!], { maxRow: 5, smile: true, f: 3 }) : null),
  )
  // The to-do words; a done line shows as done once the Manager has ticked it. The meeting draws the plan.
  const items: BoardItem[] = (v.todos ?? []).map(t => ({
    text: t.text,
    state: t.status === 'completed' ? (life.ticked.has(t.text) ? 'done' : 'doing') : t.status === 'in_progress' ? 'doing' : 'todo',
  }))
  const B = U.board
  // Thinking at the board, the Manager doodles on it; else, with no to-dos and no meeting, it names the holiday
  // (approved round 10).
  const doodling = !meeting(v) && !items.length && v.mood === 'think' && sim.here('manager', 'board')
  const onBoard = !meeting(v) && !items.length && !doodling ? boardTheme(v.now) : null
  if (!meeting(v) && items.length) boardWords(sc, U.boardWords.x, U.boardWords.y, U.boardWords.w, U.boardWords.h, items)
  else if (meeting(v)) board(fb, B.x, B.y, B.w, B.h, true, F)
  else if (onBoard) themeWords(sc, U.boardWords.x, U.boardWords.y, U.boardWords.w, U.boardWords.h, onBoard)
  else still(fb, 'board', f => board(f, B.x, B.y, B.w, B.h, false, 0))
  skyPane(fb, U.window.x, U.window.y, U.window.w, U.window.h, sky, F)
  if (deco.window) windowFx(fb, U.window.x, U.window.y, U.window.w, U.window.h, deco.window, F)
  if (deco.snowy && deco.window !== 'snow') sillSnow(fb, U.window.x, U.window.y, U.window.w, U.window.h)
  if (rainy) rainPane(fb, U.window.x, U.window.y, U.window.w, U.window.h, F)
  // Thinking at the board (approved round 6, "Many ways to think"): doodles, more the longer the Manager stays.
  if (doodling) {
    const m = sim.actors.get('manager')!
    doodle(fb, B.x + 2, B.y + 2, 1 + ((sim.tick - m.arrivedAt) >> 1))
  }
  const it = v.workers.it
  at(DEPTH.wall, () => {
    if (hereAt('chatA') && hereAt('chatB')) waterCooler(fb, U.cooler.x, U.cooler.y, true, F)
    else still(fb, 'cooler', f => waterCooler(f, U.cooler.x, U.cooler.y, false, 0))
    // The bottle is as full as the memory is free (approved round 11); two wet umbrellas by the door on a rainy day.
    bottle(fb, U.cooler.x, U.cooler.y, bottleLeft(v.context), F)
    if (rainy) umbrellas(fb, U.umbrellas.x, U.umbrellas.y)
    U.cabinets.forEach((c, k) => {
      // The Archivist's cabinet opens on a job.
      if (k === 0 && busy('archivist')) cabinet(fb, c.x, c.y, c.w, c.h, true, F)
      else still(fb, 'cabinet ' + k, f => cabinet(f, c.x, c.y, c.w, c.h, false, 0))
    })
    rack(fb, U.rack.x, U.rack.y, U.rack.w, U.rack.h, it?.state === 'error' ? 'error' : it?.state === 'work' ? 'busy' : 'idle', F, v.bg.length)
    // The test lamp (approved round 6): amber while tests run, green when they pass, red when they fail.
    const t = it && TESTS.test(it.full) ? it.state : null
    const lamp = t === 'work' ? 'run' : t === 'linger' ? 'pass' : t === 'error' ? 'fail' : 'off'
    if (lamp === 'off') still(fb, 'test lamp', g => testLamp(g, U.testLamp.x, U.testLamp.y, 'off', 0))
    else testLamp(fb, U.testLamp.x, U.testLamp.y, lamp, F)
    // Signs on the wall over the cabinets (left of where the Archivist's bubble shows) and the rack.
    plate(sc, SIGN_AT.archivist.x, SIGN_AT.archivist.row, SIGN.archivist)
    plate(sc, SIGN_AT.it.x, SIGN_AT.it.row, SIGN.it)
    // Their name tags over the signs (approved round 8): Susan and Lauren have no desk.
    nameplate(sc, NAME_AT.archivist.x, NAME_AT.archivist.row, NAME.archivist)
    nameplate(sc, NAME_AT.it.x, NAME_AT.it.row, NAME.it)
    if (hereAt('coffee')) coffeeMachine(fb, U.coffee.x, U.coffee.y, true, F)
    else still(fb, 'coffee', f => coffeeMachine(f, U.coffee.x, U.coffee.y, false, 0))
  })
  at(DEPTH.bossChair, () => still(fb, 'boss chair', f => bossChair(f, U.bossChair.x, U.bossChair.y)))
  // The printer (approved round 6) prints while the Typist writes a file, and jams when that fails.
  const tw = v.workers.typist
  const printMode = tw && /^(✗ failed: )?Write /.test(tw.full) ? (tw.state === 'work' ? 'print' : tw.state === 'error' ? 'jam' : 'idle') : 'idle'
  at(DEPTH.printer, () =>
    printMode === 'idle' ? still(fb, 'printer', g => printer(g, U.printer.x, U.printer.y, 'idle', 0)) : printer(fb, U.printer.x, U.printer.y, printMode, F),
  )
  /** On hold, music notes rise from the Manager's hotline (approved round 6; set while the desks are drawn). */
  let holdMusic = false
  // Enough work just ended: a party (approved round 6; when, in office.ts: PARTY_TURN_MS).
  const party = v.party
  // The office cat (approved round 6): on the windowsill, on a free desk, or out and about.
  const c = sim.cat
  const pose = c.pose()
  const k = c.desk()
  // At a party (approved round 11) the cat wears a tiny party hat and sits on the Manager's monitor: drawn there only,
  // wherever it really is (it jumps there when the party starts and back when it ends).
  if (party)
    at(DEPTH.desks + 0.07, () => {
      cat(fb, U.bossMonitor.x - 1, U.bossMonitor.y, 'sit', false, 0, F)
      catHat(fb, U.bossMonitor.x + 2, U.bossMonitor.y - 7)
    })
  else if (pose === 'nap') at(DEPTH.catNap, () => cat(fb, U.catNap.x, U.catNap.y, 'nap', false, 0, F))
  else if (k >= 0) at(DEPTH.catOnDesk, () => cat(fb, k * FRONT_DESK.every + FRONT_DESK.cat.x, FRONT_DESK.cat.y, 'sit', false, 0, F))
  else {
    const [cx, cy] = c.at()
    at(cy, () => cat(fb, cx, cy, pose, c.right, c.walked >> 1, F))
  }
  // On the desks (approved round 11): an empty cup for every 10 s the Manager has thought this turn (4 at most), a
  // page for each of the Typist's edits this turn (6 at most).
  const cupCount = Math.min(CUPS_MOST, Math.floor(life.thought / CUP_TICKS))
  if (cupCount) at(DEPTH.desks + 0.06, () => cups(fb, U.cups.x, U.cups.y, cupCount))
  if (v.edits) at(DEPTH.desks + 0.06, () => pages(fb, U.pages.x, U.pages.y, Math.min(PAGES_MOST, v.edits)))
  // A test command just passed (approved round 11): sparkles round the green lamp. (Queued here: an `at` inside the
  // wall's own draw would never run.)
  if (it?.state === 'linger' && TESTS.test(it.full) && v.now - it.since < SPARKLE_MS) at(DEPTH.top, () => sparkle(fb, U.testLamp.x, U.testLamp.y, F))
  at(DEPTH.chairs, () => still(fb, 'chairs', f => U.chairs.forEach(c => officeChair(f, c.x, c.y, c.w, c.h))))
  at(DEPTH.desks, () => {
    const cd = U.courierDesk
    still(fb, 'courier desk', f => desk(f, cd.x, cd.y, cd.w, cd.h))
    plate(sc, SIGN_AT.courier.x, SIGN_AT.courier.row, SIGN.courier)
    nameplate(sc, NAME_AT.courier.x, NAME_AT.courier.row, NAME.courier)
    // The globe at the desk's left end, the red desk phone right of the Courier.
    if (busy('courier')) globe(fb, U.globe.x, U.globe.y, true, F)
    else still(fb, 'globe', f => globe(f, U.globe.x, U.globe.y, false, 0))
    still(fb, 'phone ' + onCall, f => deskPhone(f, U.deskPhone.x, U.deskPhone.y, onCall))
    const bd = U.bossDesk
    still(fb, 'boss desk', f => desk(f, bd.x, bd.y, bd.w, bd.h))
    // The desk sign and the nameplate (approved round 8), in front of the Manager's chair.
    plate(sc, SIGN_AT.manager.x, SIGN_AT.manager.row, 'MANAGER')
    nameplate(sc, NAME_AT.manager.x, NAME_AT.manager.row, NAME.manager)
    const gaming = managerFree(v) && life.activity('manager') === 'game' && sim.here('manager', 'chair')
    const on = isWork(v.mood)
    if (on || gaming) monitor(fb, U.bossMonitor.x, U.bossMonitor.y, on, F, gaming)
    else still(fb, 'boss monitor', f => monitor(f, U.bossMonitor.x, U.bossMonitor.y, false, 0))
    // On the desk: the pot's foot on the desk top (y 39).
    still(fb, 'plant', f => plant(f, U.plant.x, U.plant.y))
    // The Manager's red hotline (approved round 6): your OK, a question, or on hold, the handset at the Manager's ear.
    const calling = sim.here('manager', 'chair') && (v.mood === 'permission' || v.mood === 'ask' || v.mood === 'hold') && !managerFree(v)
    still(fb, 'boss phone ' + calling, f => deskPhone(f, U.bossPhone.x, U.bossPhone.y, calling))
    holdMusic = calling && v.mood === 'hold'
    if (deco.desk) deskDecor(fb, U.plant.x, U.plant.y, deco.desk, F)
    if (deco.stockings) stockings(fb, U.stockings.xs, U.stockings.y)
    if (party) cake(fb, U.cake.x, U.cake.y, F)
    const td = U.typistDesk
    still(fb, 'typist desk', f => desk(f, td.x, td.y, td.w, td.h))
    plate(sc, SIGN_AT.typist.x, SIGN_AT.typist.row, SIGN.typist)
    nameplate(sc, NAME_AT.typist.x, NAME_AT.typist.row, NAME.typist)
    if (busy('typist')) typewriter(fb, U.typewriter.x, U.typewriter.y, true, F)
    else still(fb, 'typewriter', f => typewriter(f, U.typewriter.x, U.typewriter.y, false, 0))
  })
  const seated = sim.seated()
  const D = FRONT_DESK
  /** The video call's bubble and check (drawn with the others). */
  const calls: [number, number, string, Tone][] = []
  const callIcons: [number, number, Icon][] = []
  for (let i = 0; i < DESKS; i++) {
    const dx = i * D.every
    const id = seated[i]
    const sec = id ? v.secs.find(s => s.id === id) : undefined
    const deskSpot = DESK_SPOTS[i]!
    const here = !!id && sim.here(secActor(id), deskSpot)
    const owner = DESK_OWNER[i]
    const kind = DESK_KIND[i]!
    // The plant corner (approved round 6): a fern, a flowering bush, the watering can (in hand while someone waters).
    if (kind === 'plants') {
      const watering = hereAt('garden')
      // (The flower's only change is every 8 frames: `gardenArt` reads `f >> 3`.)
      const bloom = ((F >> 3) % 2) * 8
      if (deco.tree || deco.poinsettia || deco.floor || deco.eggs) at(DEPTH.plantCorner, () => plantCorner(fb, dx, F, watering, deco))
      else at(DEPTH.plantCorner, () => still(fb, 'plant corner ' + watering + ' ' + bloom, g => gardenArt(g, dx, bloom, watering)))
      continue
    }
    // The video-call desk (approved round 6); whoever works from home shows on the screen.
    if (kind === 'call') {
      const on = ROLES.filter(r => remote(r) && v.workers[r])
      // The office opening (approved round 7): with no job on, the two from home say hi, smiling, a heart over the TV.
      const hi = on.length ? null : life.caller(sim.tick)
      const r = on.length ? on[(sim.tick >> 4) % on.length]! : hi
      const w = r && !hi ? v.workers[r]! : null
      if (hi) callIcons.push([dx + 7, 44, 'heart'])
      at(DEPTH.frontDesks, () => {
        still(fb, 'front desk ' + i, f => desk(f, dx + D.desk.x, D.desk.y, D.desk.w, D.desk.h))
        callScreen(fb, dx, F, r && (w || hi) ? g => drawPerson(g, dx + 4, 46, LOOK[r], { maxRow: 6, arms: 'talk', talk: !w || w.state === 'work' ? 'speak' : 'listen', smile: !w || w.state === 'linger', f: F }) : null)
        plate(sc, dx + D.sign.x, D.sign.row, r ? SIGN[r] : DESK_SIGN.call)
        // The caller's name at the bottom of the screen (approved round 8), as a video call shows it.
        if (r) sc.text(dx + D.tvName.x, D.tvName.row, NAME[r], '#ffffff', '#20242c')
      })
      if (r && w) {
        if (w.state === 'work') calls.push([dx + 7, bubbleRow(SPOTS.desk0.feet), life.hold(r, w.short, sim.tick), ''])
        else if (w.state === 'error') calls.push([dx + 7, bubbleRow(SPOTS.desk0.feet), life.hold(r, w.short, sim.tick), 'bad'])
        else if (v.now - w.since < 1500) callIcons.push([dx + 7, 44, 'check'])
      }
      continue
    }
    // (Own work at the desk turns the monitor on too.)
    const ownerWorks = !id && !!owner && (v.workers[owner]?.state === 'work' || life.activity(owner) === 'own') && sim.here(owner, deskSpot)
    at(DEPTH.frontChairs, () => still(fb, 'front chair ' + i, f => officeChair(f, dx + D.chair.x, D.chair.y, D.chair.w, D.chair.h)))
    at(DEPTH.frontDesks, () => {
      still(fb, 'front desk ' + i, f => desk(f, dx + D.desk.x, D.desk.y, D.desk.w, D.desk.h))
      plate(sc, dx + D.sign.x, D.sign.row, id ? 'AGENT' : DESK_SIGN[kind])
      // The name tag (approved round 8): the owner's (Molly's), or an agent's own name while it sits there.
      const name = id ? sec?.name : owner ? NAME[owner] : undefined
      if (name) nameplate(sc, dx + D.nameplate.x, D.nameplate.row, name.slice(0, D.nameplate.most))
      const on = (here && sec?.status === 'run') || ownerWorks
      if (on) monitor(fb, dx + D.monitor.x, D.monitor.y, true, F + i)
      else still(fb, 'front monitor ' + i, f => monitor(f, dx + D.monitor.x, D.monitor.y, false, 0))
      if (viewing && id === viewing) {
        const fr = D.frame
        fb.r(dx + fr.x, fr.y, fr.w, 1, P.spot)
        fb.r(dx + fr.x, fr.y, 1, fr.h, P.spot)
        fb.r(dx + fr.x + fr.w - 1, fr.y, 1, fr.h, P.spot)
      }
    })
  }

  const bubbles: [number, number, string, Tone, number?][] = []
  const icons: [number, number, Icon][] = []
  const thoughts: [number, number][] = []

  // The line at the door (approved round 12): running agents work there on a laptop, and one at a time speaks, every
  // 2 s: each running one its job, then the count of those that truly wait (or that wait outside).
  let speaker: string | null = null
  let lineWords = ''
  {
    const line = [...sim.actors.values()].filter(a => agentOf(a.id) !== undefined && among(WAIT_SPOTS, a.dest) && a.arrivedAt >= 0 && !a.leaving)
    const runs = (a: { id: string }) => v.secs.find(s => s.id === agentOf(a.id))?.status === 'run'
    const run = line.filter(runs)
    const rest = line.filter(a => !runs(a))
    const waiting = v.secs.filter(s => !seated.includes(s.id) && s.status !== 'run').length
    const outside = v.secs.filter(s => !seated.includes(s.id) && s.status === 'run' && !run.some(a => agentOf(a.id) === s.id)).length
    lineWords = waiting ? waiting + ' in line' : outside ? '+' + outside + ' outside' : ''
    // (The count is said by the first waiting one, or else by the last running one in its own turn.)
    const by = lineWords ? (rest[0] ?? run[run.length - 1]) : undefined
    const turns = [...run.map(a => a.id as string), ...(by ? ['count'] : [])]
    const k = turns.length ? turns[(sim.tick >> 4) % turns.length]! : null
    speaker = k === 'count' ? (by!.id as string) + ' count' : k
  }
  for (const a of sim.actors.values()) {
    // Waiting a moment outside before coming in: not in the picture yet. Waiting their turn to walk out (night, the
    // Janitor) or to turn back: still standing where they were (round 9: they blinked out for up to 3 s).
    if (sim.unseen(a)) continue
    const spot = SPOTS[a.dest]
    const here = a.arrivedAt >= 0 && !a.leaving
    const [px, py] = sim.at(a)
    const walking = !here && a.delay <= 0
    const sitting = here && spot.seat
    const feet = sitting ? spot.feet : py
    const top = feet - 12
    let arms: Arms = 'down'
    let smile = false
    let eyes: 'closed' | undefined
    let lk: Look
    let bubble: [string, Tone] | null = null
    /** On a job: hands hop and paper flies, so you can tell who works. */
    let working = false
    /** Approved round 11: cheering at the party (a slice of cake in hand); a job just failed (a sweat drop). */
    let cheer = false
    let sweaty = false
    /** Something drawn over them (the parcel). */
    let extra: ((top: number, x: number, f: number) => void) | null = null

    if (a.id === 'manager') {
      lk = LOOK.manager
      const seat = here && a.dest === 'chair'
      // Night (approved round 9): sitting up until the staff are out of the door, then home too.
      const closing = v.mood === 'idle' && v.night && seat
      const act = managerFree(v) ? life.activity('manager') : null
      if (act) {
        arms = BREAK_ARMS[act]
        smile = act === 'game' || act === 'chat' || act === 'visit'
      } else if (seat) arms = MANAGER_ARMS[v.mood] ?? 'down'
      else if (a.dest === 'board' && here) arms = v.mood === 'plan' || life.pending.length || sim.tick < life.tickShow || v.mood === 'think' ? 'point' : MANAGER_ARMS[v.mood] ?? 'down'
      else arms = sim.tick < life.bangUntil ? 'point' : v.mood === 'think' ? (a.dest === 'coffee' && here ? 'mug' : 'chin') : 'down'
      // (Approved round 6) notes while thinking; pointing at who gets the job; on the hotline to you; the party.
      const call = life.calling(sim.tick)
      if (seat && !act) {
        if (v.mood === 'think' && life.pose === 'notes') arms = 'read'
        if (call) arms = 'point'
        if (v.mood === 'permission' || v.mood === 'ask' || v.mood === 'hold') arms = 'deskPhone'
      }
      if (party) arms = 'up'
      if (closing) arms = 'down'
      smile ||= v.mood === 'done' || (seat && REPORT_SPOTS.some(hereAt))
      const key = seat ? DEPTH.bossSeat : py
      const pose: Arms = walking ? (act === 'mug' ? 'walkMug' : 'walk') : arms
      const face = walking ? sim.facing(a) : act ? faceTo('manager', a.dest, px) : 'down'
      at(key, () => {
        drawPerson(fb, px, top, LOOK.manager, { seat, f: walking ? walkStep(a) : F, arms: pose, eyes, smile, face, talk: talkOf('manager'), hat })
        if (party && !walking) slice(fb, px, top, F)
      })
      const b = MANAGER_BUBBLE[v.mood]
      if (seat) {
        if (act) {
          /* on a break at the desk: no bubble */
        }
        // The lightbulb (approved round 6): the Manager calls whoever gets the job, by name (round 8).
        else if (call) bubbles.push([BOSS_BUBBLE.words.x, BOSS_BUBBLE.words.row, NAME[call] + '!', ''])
        else if (v.mood === 'think' || life.think > 0) thoughts.push([BOSS_BUBBLE.think.x, BOSS_BUBBLE.think.y])
        else if (b) bubbles.push([BOSS_BUBBLE.words.x, BOSS_BUBBLE.words.row, b[0], b[1]])
      } else if (walking) {
        // Hurrying back to the desk: the news shows at once, over the head.
        if (b && isUrgent(v.mood)) bubbles.push([px + 3, bubbleRow(py), b[0], b[1]])
      } else {
        if (b && !act) bubbles.push([px + 3, bubbleRow(py), b[0], b[1]])
        else if (life.think > 0 && top >= 10) thoughts.push([px + 6, top - 10])
      }
      const ic = here ? life.icon(sim, v, 'manager') : null
      if (ic) icons.push([px + (act ? 3 : 5), top - 1 - lift, ic])
      continue
    }

    const agent = agentOf(a.id)
    if (agent !== undefined) {
      const id = agent
      const sec = v.secs.find(s => s.id === id)
      lk = secLook(sim.lookOf(id) ?? sec?.order ?? 0)
      if (among(WAIT_SPOTS, a.dest)) {
        // In line at the door, no desk yet (approved round 12): a running one works on a laptop; the bubbles take turns.
        if (sec?.status === 'run') {
          arms = 'laptop'
          working = true
          if (speaker === a.id) bubble = [life.hold(a.id, sec.short, sim.tick), '']
        }
        if (speaker === a.id + ' count') bubble = [lineWords, 'warn']
      } else if (sec) {
        working = sec.status === 'run'
        arms = sec.status === 'run' ? 'type' : sec.status === 'done' ? 'up' : sec.status === 'idle' ? 'mug' : 'down'
        smile = sec.status === 'done'
        const sb = secBubble(sec)
        bubble = [life.hold(a.id, sb[0], sim.tick), sb[1]]
        // The Manager looking over their shoulder: the Manager's bubble shows, not theirs.
        const k = among(DESK_SPOTS, a.dest) ? DESK_SPOTS.indexOf(a.dest) : -1
        if (k >= 0 && sim.here('manager', PATROL_SPOTS[k]!)) bubble = null
      }
    } else if (a.id === 'janitor') {
      lk = LOOK.janitor
      // Sweeping the whole office: the broom goes along on the walk (in and out too).
      arms = walking ? 'walkBroom' : 'broom'
    } else if (isRole(a.id)) {
      const role = a.id
      const w = v.workers[role]
      lk = LOOK[role]
      const act = life.activity(role)
      const desk = among(DESK_SPOTS, a.dest) ? DESK_SPOTS.indexOf(a.dest) : -1
      const sup = SUP[role]
      // The Manager just came over ("!"), or looks over their shoulder at a front desk: their words wait.
      const told = (sim.tick < life.bangUntil && sup !== undefined && sim.here('manager', sup)) || (desk >= 0 && sim.here('manager', PATROL_SPOTS[desk]!))
      const atHome = a.dest === HOME[role]
      // An agent borrowed their desk: they work from where they are, on the phone.
      const away = !!w && !atHome && sim.borrowed(role)
      if (w && (atHome || away)) {
        if (w.state === 'work') {
          working = true
          arms = away ? 'phone' : role === 'archivist' ? (/^Search|^Find/.test(w.full) ? 'magnify' : 'folder') : role === 'courier' ? 'phone' : (WORK_ARMS[role] ?? 'type')
          bubble = told ? null : [life.hold(role, w.short, sim.tick), '']
        } else if (w.state === 'error') {
          bubble = told ? null : [life.hold(role, w.short, sim.tick), 'bad']
          sweaty = true
        }
        // Just finished: a sip at the station until they report or take up their own things.
        else arms = act ? BREAK_ARMS[act] : 'mug'
      } else if (act) arms = BREAK_ARMS[act]
      // Own work: their own tools at their station; at a spare spot (an agent has the desk), notes in hand.
      if (act === 'own' && !(w && w.state !== 'linger')) arms = atHome ? OWN_ARMS[role] : 'read'
      // Reporting where they are (the Manager is away): on the phone.
      if (act === 'report' && !among(REPORT_SPOTS, a.dest)) arms = 'phone'
      if (act === 'stretch' && !walking) eyes = 'closed'
      if (walking && act === 'mug') arms = 'walkMug'
      // The IT girl's laptop (approved round 8): open at the rack, or shut under her arm to report and back.
      if (role === 'it' && life.lap) arms = life.lap === 'open' ? 'laptop' : walking ? 'walkLaptop' : 'laptopShut'
      // Ship it (approved round 6): packing a git push, then carrying the parcel to the door; the party.
      if (role === 'courier' && ((w?.state === 'work' && /\bgit push\b/.test(w.full)) || (act === 'ship' && !(here && sim.tick > (life.acts.get('courier')?.until ?? 0) - 4)))) {
        const packing = w?.state === 'work'
        if (packing) arms = 'down'
        extra = (top2, x2, f2) => parcel(fb, x2, top2, f2, packing, '#e8b58e')
      }
      // Just in at the office opening (approved round 7): a wave and a smile.
      if (act === 'hello') smile = true
      if (party && !(w && w.state === 'work') && !walking) {
        arms = 'up'
        smile = true
        cheer = true
      }
      // At the desk the Courier calls on the desk phone (the smartphone only away from it).
      if (role === 'courier' && arms === 'phone' && here && a.dest === 'courier') {
        arms = 'deskPhone'
        onCall = true
      }
      const ic = here ? life.icon(sim, v, role) : null
      if (ic) icons.push([px + 3, top - 1 - lift, ic])
    } else continue

    if (a.leaving) bubble = null
    const person = lk
    const pose = walking && arms !== 'walkMug' && arms !== 'walkBroom' && arms !== 'walkLaptop' ? 'walk' : arms
    const busyNow = working && here
    // At work everything moves every tick (8 a second); otherwise at the calm 4; after Esc nothing moves.
    const pf = v.frozen ? F + a.id.length : walking ? walkStep(a) : busyNow ? tick : F + a.id.length
    const face = walking ? sim.facing(a) : isRole(a.id) ? faceTo(a.id, a.dest, px) : 'down'
    const talk = pose === 'talk' && isRole(a.id) ? talkOf(a.id) : undefined
    at(sitting ? spot.feet : py, () => {
      drawPerson(fb, px, top, person, { seat: sitting, f: pf, arms: pose, smile, eyes, seed: a.id.length, busy: busyNow, face, talk, hat: a.id === 'janitor' ? undefined : hat })
      if (busyNow) workFx(fb, px, top, pf)
      if (extra && face !== 'up') extra(top, px, pf)
      if (cheer) slice(fb, px, top, pf)
      if (sweaty && here) sweat(fb, px, top, F)
    })
    // The IT girl's bubble starts right of the board, so it never covers the to-do words.
    const minX = a.id === 'it' && a.dest === 'it' ? IT_BUBBLE_X : 0
    if (here && bubble && a.id !== 'janitor') bubbles.push([spot.x + 3, bubbleRow(spot.feet), bubble[0], bubble[1], minX])
  }

  draws.sort((a, b) => a[0] - b[0]).forEach(([, fn]) => fn())
  // Over everyone (approved round 6): a paper plane, the party's confetti, hold music.
  const pl = life.plane
  if (pl) {
    const t = Math.min(1, (sim.tick - pl.at) / 16)
    plane(fb, pl.from[0] + (pl.to[0] - pl.from[0]) * t, pl.from[1] + (pl.to[1] - pl.from[1]) * t - Math.sin(Math.PI * t) * 7, pl.to[0] >= pl.from[0])
  }
  if (party) confetti(fb, F)
  if (holdMusic) holdNotes(fb, U.holdNotes.x, U.holdNotes.y, F)
  icons.push(...callIcons)
  bubbles.push(...calls)
  // A bubble goes over any letters under it (a sign, the board), and so does a person in front of them (settle).
  for (const [x, y] of thoughts) {
    const bx = Math.max(0, Math.min(x, fb.w - 9))
    sc.cover(bx, y, bx + 8, y + 9)
    thinkBubble(fb, x, y, F, life.think)
  }
  for (const [cx, bottom, ic] of icons) {
    const bx = Math.max(0, Math.min(cx - 3, fb.w - 7))
    sc.cover(bx, bottom - 7, bx + 6, bottom)
    iconBubble(fb, cx, bottom, ic)
  }
  for (const [cx, row, words, tone, minX] of bubbles) textBubble(sc, cx, row, words, tone, minX)
  sc.settle()
  // Everyone has gone home (approved round 9): the lights are off, what glows stays lit.
  if (sim.dark(v)) {
    const W = U.window
    const R = U.rack
    lightsOff(
      sc,
      (x, y, c) =>
        (x > W.x && x < W.x + W.w - 1 && y > W.y && y < W.y + W.h - 1 && !CAT_INK.has(c) && c !== WINDOW_FRAME) ||
        (x >= R.x && x < R.x + R.w && y >= R.y && y < R.y + R.h && LED_INK.has(c)) ||
        (y <= 2 && deco.wall === 'garland' && LIGHT_INK.has(c)) ||
        (deco.tree >= 2 && x <= 8 && y >= 41 && y <= 54 && LIGHT_INK.has(c) && treeLit(x, y)) ||
        (deco.desk === 'xmas' && x >= U.plant.x && x <= U.plant.x + 4 && y >= U.plant.y - 1 && y <= U.plant.y + 3 && LIGHT_INK.has(c)) ||
        (x === U.coffee.x + 4 && y === U.coffee.y + 1) ||
        (x === U.printer.x + 5 && y === U.printer.y + 1),
      // Moonlight through the two panes, slanting down to the left across the floor.
      (x, y) => {
        const k = y - MOON_AT.y
        return k >= 0 && k <= 10 && k !== 5 && x <= MOON_AT.x - k && x >= MOON_AT.x - 4 - k
      },
    )
    // The napping cat's eyes glow in the dark (approved round 11): drawn after the lights go off.
    if (pose === 'nap') catEyes(sc, U.catNap.x, U.catNap.y, F)
  }
  return sc
}
/** In the dark: the colors that glow where they are (the cat on the sill does not, but for its eyes; the window's frame does not). */
const CAT_INK = new Set(['#f0a050', '#c06a2a', '#2a2230', '#f08aa0', '#fff1e0'].map(C))
const WINDOW_FRAME = C('#eef1f4')
/** The rack's lights and the test lamp. */
const LED_INK = new Set(['#3fd273', '#e04b4b', '#f2b33d', '#5ff08a', '#ff5050', '#ffc94a', '#c8ffd8', '#ffc8c8', '#fff0b8'].map(C))
/**
 * Christmas lights and the star. (Not the ornaments: their red is the clock's second hand too, their gold the brass
 * of the MAIL sign behind the tree, which would glow with them; two are a light's blue, so on the tree only the
 * lights' own places glow: `treeLit`.)
 */
const LIGHT_INK = new Set(['#ff5050', '#ffd84a', '#5fb8ff', '#5ff08a', '#ffffff', '#fffbe6', '#ffe27a'].map(C))
/** Where the moonlight lands: the right end of its top row on the floor. */
const MOON_AT = { x: 56, y: 22 }

const secBubble = (s: Sec): [string, Tone] =>
  s.status === 'run' ? [s.short, ''] : s.status === 'done' ? ['Done!', 'good'] : s.status === 'fail' ? ['Stopped', 'bad'] : ['waiting', 'warn']
