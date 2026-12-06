// The session's events as office changes (hooks/events.ts), through the real hooks: what the list says after them.

import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const PANE = {
  plugin: 'pixel-office',
  component: 'Pane',
  requestId: 'office',
  surface: 'desktop',
  props: { title: 'Office', isFocused: false, bodyColumns: 64, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

/** The engine's side: a clock, and every event the office listens to answered plainly. */
function setup(on: On) {
  mock.clock(on, { now: 1_000_000 })
  mock.store(on)
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('tool.call', () => ({ result: {} }))
  on('classic.PermissionRequest', () => ({}))
  on('classic.PermissionDenied', () => ({}))
}
/** The list's words, one string. */
const list = async ($: Engine): Promise<string> => {
  const ui = await $.ui.mount(PANE)
  const all = (await ui.findAll({ type: 'Text' })).map(t => String((t as { text?: unknown }).text ?? '')).join(' | ')
  await ui.unmount()
  return all
}

describe('dialogs end when answered', () => {
  test("a \"Your OK?\" for one of the Manager's own tools (entering plan mode) ends with that call", async ($, on) => {
    setup(on)
    await $.turn.start({ text: 'plan it', turnId: 't1' })
    await $.classic.PermissionRequest({ tool_name: 'EnterPlanMode', tool_input: {} } as never)
    expect(await list($)).toContain('Needs your OK')
    await $.tool.call({ tool: 'EnterPlanMode', tool_use_id: 'c1' } as never)
    expect(await list($)).not.toContain('Needs your OK')
  })

  test("a \"no\" to an agent's call is forgotten when that call ends: it never marks a later call", async ($, on) => {
    setup(on)
    await $.turn.start({ text: 'go', turnId: 't1' })
    await $.classic.PermissionDenied({ tool_name: 'Bash', tool_input: { command: 'rm x' }, tool_use_id: 'c9', agent_id: 'a1' } as never)
    await $.tool.call({ tool: 'Bash', tool_use_id: 'c9', command: 'rm x', agentId: 'a1' } as never)
    // (The same id again, for the Manager this time: only a "no" still remembered could call it refused.)
    await $.tool.call({ tool: 'Bash', tool_use_id: 'c9', command: 'npm test' } as never)
    expect(await list($)).not.toContain('you said no')
  })
})
