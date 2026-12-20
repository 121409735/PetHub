import { describe, expect, it } from 'vitest'
import { DRAG_THRESHOLD_PX, isDragStart } from './drag'

describe('拖动开始阈值', () => {
  it('位移小于阈值不算拖动', () => {
    expect(isDragStart({ x: 100, y: 100 }, { x: 100, y: 100 })).toBe(false)
    expect(isDragStart({ x: 100, y: 100 }, { x: 102, y: 100 })).toBe(false)
    expect(isDragStart({ x: 100, y: 100 }, { x: 100, y: 103 })).toBe(false)
  })

  it('位移达到阈值算拖动', () => {
    expect(isDragStart({ x: 100, y: 100 }, { x: 100, y: 100 + DRAG_THRESHOLD_PX })).toBe(true)
    expect(isDragStart({ x: 100, y: 100 }, { x: 100 - DRAG_THRESHOLD_PX, y: 100 })).toBe(true)
    expect(isDragStart({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(true)
  })

  it('可自定义阈值', () => {
    expect(isDragStart({ x: 0, y: 0 }, { x: 5, y: 0 }, 6)).toBe(false)
    expect(isDragStart({ x: 0, y: 0 }, { x: 6, y: 0 }, 6)).toBe(true)
  })
})
