import { describe, expect, it } from 'vitest'
import {
  POMODORO_DURATION_MS,
  createPomodoro,
  formatCountdown,
  pausePomodoro,
  progressPercent,
  remainingAt,
  resetPomodoro,
  sanitizePomodoroState,
  settlePomodoro,
  startPomodoro,
} from './lib'

describe('pomodoro 计时核心（注入时钟）', () => {
  it('开始后按绝对结束时间计算剩余，无累计漂移', () => {
    const t0 = 1_700_000_000_000
    const state = startPomodoro(createPomodoro(), t0)
    expect(state.status).toBe('running')
    expect(state.endsAt).toBe(t0 + POMODORO_DURATION_MS)

    // 模拟 60 分钟、每 7 秒一次的不规则 tick
    let now = t0
    const ticks: number[] = []
    while (now < t0 + 60 * 60_000) {
      now += 7_000
      ticks.push(now)
    }
    const expectedRemaining = Math.max(0, state.endsAt! - now)
    expect(remainingAt(state, now)).toBe(expectedRemaining)
    expect(remainingAt(state, now)).toBe(0)

    // 25 分钟整点结算恰好完成一次
    const settledBefore = settlePomodoro(state, state.endsAt! - 1)
    expect(settledBefore.finished).toBe(false)
    const settled = settlePomodoro(state, state.endsAt!)
    expect(settled.finished).toBe(true)
    expect(settled.state.status).toBe('idle')
    expect(settled.state.remainingMs).toBe(POMODORO_DURATION_MS)
  })

  it('60 分钟后剩余时间只由真实时刻决定，与 tick 次数无关', () => {
    const t0 = 1_700_000_000_000
    const running = startPomodoro(createPomodoro(), t0)
    const now = t0 + 60 * 60_000
    expect(remainingAt(running, now)).toBe(0)
    expect(progressPercent(running, now)).toBe(100)
  })

  it('暂停/继续保留剩余时间', () => {
    const t0 = 1_000_000
    let state = startPomodoro(createPomodoro(60_000), t0)
    const paused = pausePomodoro(state, t0 + 20_000)
    expect(paused.status).toBe('paused')
    expect(paused.endsAt).toBeNull()
    expect(remainingAt(paused, t0 + 999_999)).toBe(40_000)
    state = startPomodoro(paused, t0 + 500_000)
    expect(state.endsAt).toBe(t0 + 540_000)
    expect(remainingAt(state, t0 + 510_000)).toBe(30_000)
  })

  it('重置回初始时长', () => {
    const state = resetPomodoro(pausePomodoro(startPomodoro(createPomodoro(30_000), 0), 10_000))
    expect(state).toEqual({
      status: 'idle',
      durationMs: 30_000,
      endsAt: null,
      remainingMs: 30_000,
    })
  })

  it('格式化与进度', () => {
    expect(formatCountdown(25 * 60_000)).toBe('25:00')
    expect(formatCountdown(61_000)).toBe('01:01')
    expect(formatCountdown(1)).toBe('00:01')
    expect(formatCountdown(0)).toBe('00:00')
    const state = startPomodoro(createPomodoro(100_000), 0)
    expect(progressPercent(state, 25_000)).toBe(25)
  })

  it('恢复存储时清洗脏数据与过期任务', () => {
    expect(sanitizePomodoroState('bad', 0)).toEqual(createPomodoro())
    expect(
      sanitizePomodoroState({ status: 'running', durationMs: 60_000, endsAt: 500 }, 1000),
    ).toEqual(createPomodoro(60_000))
    const restored = sanitizePomodoroState(
      { status: 'running', durationMs: 60_000, endsAt: 61_000 },
      1000,
    )
    expect(restored.status).toBe('running')
    expect(remainingAt(restored, 1000)).toBe(60_000)
    const paused = sanitizePomodoroState(
      { status: 'paused', durationMs: 60_000, remainingMs: 999_999 },
      0,
    )
    expect(paused.remainingMs).toBe(60_000)
  })
})
