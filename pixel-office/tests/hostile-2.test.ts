import { expect, test } from 'claude-code/testing'

import { hostileDays } from './hostile'

// Two hostile office days (tests/hostile.ts), every rule checked every tick. Four files run side by side.
test('hostile office days, part 2: every rule holds every tick', { timeoutMs: 60_000 }, () => {
  expect(hostileDays([3, 4], 2500).broken).toEqual([])
})
