import { expect, test } from 'claude-code/testing'

import { drawDays } from './drawing'

// Two of the eight dated office days (tests/drawing.ts), every frame checked, then drawn again with the caches off.
test('dated office days, part 1: every frame is whole, letters never show through, the dark only glows where lit, the caches change nothing', { timeoutMs: 60_000 }, () => {
  const { broken, dark } = drawDays([0, 1], 600, 200)
  expect(broken).toEqual([])
  expect(dark).toBeGreaterThan(0)
})
