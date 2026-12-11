import { expect, test } from 'claude-code/testing'

import { EVERY, GOLDEN, TICKS } from './golden'
import { fingerprints } from './scenario'

// The golden day is checked in this many parts, one test file each (golden-1.test.ts …): the files run side by side.
export const PARTS = 6

/**
 * The guard for every speed-up and tidy-up: a seeded office day must draw exactly the frames it drew before, pixel
 * for pixel (full office, both cameras, a short office, the list). Part `k` (1..PARTS) draws its share of the day,
 * after running the ticks before it undrawn. A changed hash names the block of ticks that differs.
 */
export function goldenPart(k: number): void {
  const blocks = GOLDEN.length
  const first = Math.floor(((k - 1) * blocks) / PARTS)
  const last = Math.floor((k * blocks) / PARTS)
  test(`a seeded office day draws every frame exactly as approved (part ${k} of ${PARTS})`, { timeoutMs: 60_000 }, () => {
    expect(TICKS).toBe(blocks * EVERY)
    const got = fingerprints(TICKS, EVERY, 1, first * EVERY, last * EVERY)
    const bad = got.flatMap((h, j) => (h === GOLDEN[first + j] ? [] : ['ticks ' + (first + j) * EVERY + '-' + ((first + j + 1) * EVERY - 1)]))
    expect(bad).toEqual([])
    expect(got.length).toBe(last - first)
  })
}
