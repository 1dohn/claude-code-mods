// uf-A13, a counterexample of the model that did NOT replay on the real code (the test passes): kept as the record.
// (The replays of fixed rules are tests in each mod now.)
// To run: copy this file into usage-forecast/tests/ and run `claude plugin test .` there.
import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine, TestBody } from 'claude-code/testing'

const NOW = Date.parse('2026-10-10T10:00:00Z')
const props = (isWorking: boolean) => ({ hasSurvey: false, isCollapsed: false, isWorking, maxRows: 20, bodyColumns: 140, scroll: { offset: 0, bodyRows: 20 }, view: {} })
const band = { plugin: 'usage-forecast', surface: 'terminal', component: 'AbovePrompt' } as const
const limit = (kind: string, percentUsed: number, resetsAt = '2026-10-10T21:50:00Z') => ({ kind, percentUsed, resetsAt })
type Reading = { tokens?: number; limits?: ReturnType<typeof limit>[]; isFailing?: boolean }
const harness = (on: Parameters<TestBody>[1], first: Reading) => {
  const state = { failing: !!first.isFailing, usage: { startedAt: NOW, context: { window: 200000, tokens: first.tokens }, rateLimits: first.limits ?? [] } as any }
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
  on('session.usage', () => {
    if (state.failing) throw new Error('usage unavailable')
    return { value: state.usage } as never
  })
  on('session.start', () => ({ cwd: '/' }) as never)
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* ($, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
  })
  on('turn.complete', () => ({ text: '' }))
  on('session.compact', ($, e) => ({ messages: e.messages }) as never)
  on('session.end', () => ({ sessionId: 's' }) as never)
  on('session.measure', ($, e) => ({ changed: e.changed }))
  return state
}
const start = ($: Engine) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true } as never)
const step = async ($: Engine, turnId: string) => {
  for await (const _ of $.turn.step({ turnId, index: 0, model: 'm', messageCount: 1 } as never)) void _
}
const complete = ($: Engine, turnId: string, extra: Record<string, unknown> = { reason: 'answer' }) =>
  $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId, ...extra } as never)
const sharedStore = (on: Parameters<TestBody>[1], entries: Record<string, unknown> = {}) => {
  const saved: Record<string, unknown> = { ...entries }
  on('store.get', ($, e) => ({ value: saved[e.key] }) as never)
  on('store.set', ($, e) => {
    saved[e.key] = e.value
    return { value: undefined } as never
  })
  on('store.delete', ($, e) => {
    delete saved[e.key]
    return { value: undefined } as never
  })
  on('store.keys', () => ({ value: Object.keys(saved) }) as never)
  return saved
}
const texts = async ($: Engine, working = false) => {
  const ui = await $.ui.mount({ ...band, props: props(working) })
  return (await ui.findAll({ type: 'Text' })).map((t: any) => String(t.props?.children ?? t.text ?? '')).join('|')
}

describe('replay', () => {
  test('uf-A13: the account is asked at most once a minute (a turn ends as the minute timer fires)', async ($, on) => {
    const clock = mock.clock(on, { now: NOW })
    sharedStore(on)
    harness(on, { tokens: 40000, limits: [limit('five_hour', 30)] })
    const urls: string[] = []
    on('session.authorize', () => ({ value: { handle: 'h', kind: 'bearer' } }) as never)
    on('http.fetch', ($, e) => {
      urls.push(e.url)
      return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ limits: [{ kind: 'session', percent: 31, resets_at: '2026-10-10T21:50:00+00:00' }] }) } } as never
    })
    await start($)
    await $.ui.mount({ ...band, props: props(false) })
    await clock.advance(0)
    expect(urls).toHaveLength(1)
    await $.turn.start({ text: 'a', turnId: 't0' })
    await clock.advance(10_000)
    await complete($, 't0')
    expect(urls).toHaveLength(1)
    await $.turn.start({ text: 'b', turnId: 't1' })
    await clock.advance(49_999)
    await Promise.all([clock.advance(1), complete($, 't1')])
    await clock.advance(1)
    await $.ui.mount({ ...band, props: props(false) })
    expect(urls).toHaveLength(2)
  })
})
