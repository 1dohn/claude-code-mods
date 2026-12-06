import { expect, test } from 'claude-code/testing'

import { drawEvery, frameStep } from '../hooks/loop'

test('at rest, each frame drawn is one on from the last: by day, in a quiet office (Eco) and in the dark', async () => {
  for (const [dark, eco] of [[false, false], [false, true], [true, false]] as const) {
    let quarters = 0
    const frames: number[] = []
    for (let tick = 1; tick <= 96; tick++) {
      quarters += frameStep(dark, eco, tick)
      if (tick % drawEvery(dark, eco, false) === 0) frames.push(quarters >> 2)
    }
    expect(frames.length).toBe(dark ? 12 : eco ? 24 : 48)
    // (Whatever takes turns frame by frame keeps moving: the gold frame's twinkle, the tree's star, the cat's z.)
    expect(frames.every((f, i) => i === 0 || f === frames[i - 1]! + 1)).toBe(true)
  }
})
