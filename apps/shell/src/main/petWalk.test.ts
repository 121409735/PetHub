import { describe, expect, it } from 'vitest'
import { WALK_MAX_MS, WALK_MIN_MS, walkDurationMs, walkPositionAt } from './petWalk'

describe('宠物走向面板', () => {
  it('原地不动时不需要行走时长', () => {
    expect(walkDurationMs({ x: 10, y: 10 }, { x: 10, y: 10 })).toBe(0)
  })

  it('时长按距离估算并夹在最小/最大之间', () => {
    expect(walkDurationMs({ x: 0, y: 0 }, { x: 360, y: 0 })).toBe(500)
    expect(walkDurationMs({ x: 0, y: 0 }, { x: 300, y: 400 })).toBe(694)
    expect(walkDurationMs({ x: 0, y: 0 }, { x: 20, y: 0 })).toBe(WALK_MIN_MS)
    expect(walkDurationMs({ x: 0, y: 0 }, { x: 3000, y: 0 })).toBe(WALK_MAX_MS)
  })

  it('位置插值端点精确，进度单调推进', () => {
    const from = { x: 100, y: 200 }
    const to = { x: 500, y: 100 }
    expect(walkPositionAt(from, to, 0)).toEqual({ x: 100, y: 200 })
    expect(walkPositionAt(from, to, 1)).toEqual({ x: 500, y: 100 })
    expect(walkPositionAt(from, to, -1)).toEqual({ x: 100, y: 200 })
    expect(walkPositionAt(from, to, 2)).toEqual({ x: 500, y: 100 })
    expect(walkPositionAt(from, to, Number.NaN)).toEqual({ x: 100, y: 200 })
    expect(walkPositionAt(from, to, 0.5)).toEqual({ x: 300, y: 150 })

    let lastX = from.x
    let lastY = from.y
    for (let i = 1; i <= 10; i += 1) {
      const point = walkPositionAt(from, to, i / 10)
      expect(point.x).toBeGreaterThanOrEqual(lastX)
      expect(point.y).toBeLessThanOrEqual(lastY)
      lastX = point.x
      lastY = point.y
    }
  })
})
