import { describe, expect, it } from 'vitest'
import { nextSmallActionDelay } from './smallAction'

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
})
