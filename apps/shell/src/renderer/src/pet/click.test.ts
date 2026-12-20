import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CLICK_TIMINGS,
  createClickState,
  handleClick,
  resolvePendingDouble,
  type ClickState,
} from './click'

function clickAt(state: ClickState, now: number): ReturnType<typeof handleClick> {
  return handleClick(state, now, DEFAULT_CLICK_TIMINGS)
}

describe('单击 / 双击 / 连续戳判定', () => {
  it('间隔超过阈值的两次点击都是单击', () => {
    const first = clickAt(createClickState(), 0)
    expect(first.event).toBe('single')
    const second = clickAt(first.state, 400)
    expect(second.event).toBe('single')
  })

  it('250ms 内第二下进入待定，超时后确认双击', () => {
    const first = clickAt(createClickState(), 0)
    const second = clickAt(first.state, 200)
    expect(second.event).toBe('pendingDouble')

    const early = resolvePendingDouble(second.state, 300, DEFAULT_CLICK_TIMINGS)
    expect(early.double).toBe(false)
    expect(early.state.pendingDoubleAt).toBe(200)

    const confirmed = resolvePendingDouble(second.state, 450, DEFAULT_CLICK_TIMINGS)
    expect(confirmed.double).toBe(true)
    expect(confirmed.state.pendingDoubleAt).toBeNull()

    const again = resolvePendingDouble(confirmed.state, 600, DEFAULT_CLICK_TIMINGS)
    expect(again.double).toBe(false)
  })

  it('三连击取消双击挂起，按连戳处理', () => {
    const first = clickAt(createClickState(), 0)
    const second = clickAt(first.state, 100)
    expect(second.event).toBe('pendingDouble')
    const third = clickAt(second.state, 200)
    expect(third.event).toBe('single')
    expect(third.state.pendingDoubleAt).toBeNull()
    expect(resolvePendingDouble(third.state, 500, DEFAULT_CLICK_TIMINGS).double).toBe(false)
  })

  it('2 秒内连续戳 5 次触发不耐烦并清空记录', () => {
    let state = createClickState()
    const events: string[] = []
    for (const t of [0, 100, 200, 300, 400]) {
      const res = clickAt(state, t)
      state = res.state
      events.push(res.event)
    }
    expect(events).toEqual(['single', 'pendingDouble', 'single', 'pendingDouble', 'annoyed'])
    expect(state).toEqual(createClickState())
    expect(resolvePendingDouble(state, 800, DEFAULT_CLICK_TIMINGS).double).toBe(false)
  })

  it('间隔 300ms 的 5 次点击在 2 秒窗口内也会不耐烦', () => {
    let state = createClickState()
    const events: string[] = []
    for (const t of [0, 300, 600, 900, 1200]) {
      const res = clickAt(state, t)
      state = res.state
      events.push(res.event)
    }
    expect(events).toEqual(['single', 'single', 'single', 'single', 'annoyed'])
  })

  it('超出 2 秒窗口的慢点击不会累计不耐烦', () => {
    let state = createClickState()
    const events: string[] = []
    for (const t of [0, 600, 1200, 1800, 2400]) {
      const res = clickAt(state, t)
      state = res.state
      events.push(res.event)
    }
    expect(events.every((e) => e === 'single')).toBe(true)
  })

  it('待定双击超时后才来新点击，按全新单击处理', () => {
    const first = clickAt(createClickState(), 0)
    const second = clickAt(first.state, 100)
    expect(second.event).toBe('pendingDouble')
    const third = clickAt(second.state, 600)
    expect(third.event).toBe('single')
    expect(third.state.pendingDoubleAt).toBeNull()
  })
})
