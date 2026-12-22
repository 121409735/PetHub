import { describe, expect, it } from 'vitest'
import { nextSmallActionDelay, pickSmallAction } from './smallAction'

describe('nextSmallActionDelay', () => {
  it('在可配置区间内取值', () => {
    expect(nextSmallActionDelay(() => 0, { minMs: 8000, maxMs: 20000 })).toBe(8000)
    expect(nextSmallActionDelay(() => 1, { minMs: 8000, maxMs: 20000 })).toBe(20000)
    expect(nextSmallActionDelay(() => 0.5, { minMs: 8000, maxMs: 20000 })).toBe(14000)
  })

  it('随机数越界时钳制', () => {
    expect(nextSmallActionDelay(() => -1, { minMs: 1000, maxMs: 2000 })).toBe(1000)
    expect(nextSmallActionDelay(() => 9, { minMs: 1000, maxMs: 2000 })).toBe(2000)
  })

  it('默认间隔放慢到 15~45 秒，避免频繁小动作', () => {
    expect(nextSmallActionDelay(() => 0)).toBe(15000)
    expect(nextSmallActionDelay(() => 1)).toBe(45000)
  })
})

describe('pickSmallAction', () => {
  it('按默认 30/40/30 权重划分区间', () => {
    expect(pickSmallAction(() => 0)).toBe('stretch')
    expect(pickSmallAction(() => 0.29)).toBe('stretch')
    expect(pickSmallAction(() => 0.3)).toBe('lookAround')
    expect(pickSmallAction(() => 0.69)).toBe('lookAround')
    expect(pickSmallAction(() => 0.7)).toBe('tidy')
    expect(pickSmallAction(() => 0.999)).toBe('tidy')
  })

  it('自定义权重生效，随机数越界时钳制', () => {
    const weights = { stretch: 0, lookAround: 1, tidy: 0 }
    expect(pickSmallAction(() => 0, weights)).toBe('lookAround')
    expect(pickSmallAction(() => 9, weights)).toBe('lookAround')
    expect(pickSmallAction(() => -3, weights)).toBe('lookAround')
  })

  it('权重全为 0 时回退到东张西望', () => {
    expect(pickSmallAction(() => 0.5, { stretch: 0, lookAround: 0, tidy: 0 })).toBe('lookAround')
  })
})
