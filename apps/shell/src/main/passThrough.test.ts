import { describe, expect, it } from 'vitest'
import {
  createPassThroughState,
  flushPassThrough,
  forcePassThrough,
  pendingPassThroughDelay,
  requestPassThrough,
} from './passThrough'

describe('穿透开关节流 passThrough', () => {
  it('首次切换立即生效，之后的冷却期内只记下期望不切换', () => {
    let state = createPassThroughState()
    expect(state.ignore).toBe(true)

    const first = requestPassThrough(state, false, 0)
    expect(first.apply).toBe(false)
    state = first.state
    expect(state.ignore).toBe(false)
    expect(state.lastSwitchAt).toBe(0)

    const repeat = requestPassThrough(state, false, 10)
    expect(repeat.apply).toBeNull()
    state = repeat.state

    const early = requestPassThrough(state, true, 20)
    expect(early.apply).toBeNull()
    expect(early.state.desired).toBe(true)
    expect(early.state.ignore).toBe(false)
    state = early.state
    expect(pendingPassThroughDelay(state, 20)).toBe(40)
  })

  it('冷却结束后 flush 应用最后一次期望值', () => {
    let state = requestPassThrough(createPassThroughState(), false, 0).state
    state = requestPassThrough(state, true, 20).state
    expect(pendingPassThroughDelay(state, 20)).toBe(40)

    const tooEarly = flushPassThrough(state, 30)
    expect(tooEarly.apply).toBeNull()
    state = tooEarly.state

    const done = flushPassThrough(state, 60)
    expect(done.apply).toBe(true)
    state = done.state
    expect(state.ignore).toBe(true)
    expect(pendingPassThroughDelay(state, 60)).toBeNull()
  })

  it('冷却期内来回抖动后回到当前状态则取消挂起', () => {
    let state = requestPassThrough(createPassThroughState(), false, 0).state
    state = requestPassThrough(state, true, 20).state
    const back = requestPassThrough(state, false, 30)
    expect(back.apply).toBeNull()
    state = back.state
    expect(state.desired).toBe(false)
    expect(pendingPassThroughDelay(state, 30)).toBeNull()
    expect(flushPassThrough(state, 100).apply).toBeNull()
  })

  it('连续快速划过最多每 60ms 切一次', () => {
    let state = createPassThroughState()
    const times = [0, 10, 20, 30, 40, 50]
    const applied: Array<{ at: number; value: boolean | null }> = []
    for (let i = 0; i < times.length; i++) {
      const desired = i % 2 === 0 ? false : true
      const res = requestPassThrough(state, desired, times[i])
      state = res.state
      applied.push({ at: times[i], value: res.apply })
    }
    expect(applied.filter((a) => a.value !== null)).toEqual([{ at: 0, value: false }])
    const flushed = flushPassThrough(state, 60)
    expect(flushed.apply).toBe(state.desired)
  })

  it('forcePassThrough 直接重置状态并更新时间基准', () => {
    const state = forcePassThrough(false, 100)
    expect(state).toEqual({ ignore: false, desired: false, lastSwitchAt: 100 })
    const next = requestPassThrough(state, true, 120)
    expect(next.apply).toBeNull()
    expect(pendingPassThroughDelay(next.state, 120)).toBe(40)
  })
})
