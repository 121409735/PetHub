import { describe, expect, it } from 'vitest'
import { isNightTime } from './night'

function at(hour: number, minute = 0, second = 0): Date {
  return new Date(2026, 11, 20, hour, minute, second)
}

describe('isNightTime（默认 23:00–06:00）', () => {
  it('深夜边界：23:00 起算，06:00 结束', () => {
    expect(isNightTime(at(22, 59, 59))).toBe(false)
    expect(isNightTime(at(23, 0))).toBe(true)
    expect(isNightTime(at(23, 30))).toBe(true)
    expect(isNightTime(at(0, 0))).toBe(true)
    expect(isNightTime(at(5, 59, 59))).toBe(true)
    expect(isNightTime(at(6, 0))).toBe(false)
    expect(isNightTime(at(12, 0))).toBe(false)
  })

  it('可注入其它时间段', () => {
    const window = { startHour: 22, endHour: 2 }
    expect(isNightTime(at(21, 59), window)).toBe(false)
    expect(isNightTime(at(22, 0), window)).toBe(true)
    expect(isNightTime(at(1, 30), window)).toBe(true)
    expect(isNightTime(at(2, 0), window)).toBe(false)
  })

  it('起止相同视为不进入深夜', () => {
    expect(isNightTime(at(23, 0), { startHour: 6, endHour: 6 })).toBe(false)
  })

  it('支持跨同日的白昼时间段', () => {
    const window = { startHour: 9, endHour: 17 }
    expect(isNightTime(at(10, 0), window)).toBe(true)
    expect(isNightTime(at(17, 0), window)).toBe(false)
  })
})
