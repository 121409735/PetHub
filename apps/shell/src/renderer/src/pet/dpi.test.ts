import { describe, expect, it } from 'vitest'
import { canvasBackingSize, clientToBackingPixel } from './dpi'

describe('DPI 换算', () => {
  it('100% / 125% / 150% 下 canvas 物理尺寸', () => {
    expect(canvasBackingSize(64, 1)).toBe(64)
    expect(canvasBackingSize(64, 1.25)).toBe(80)
    expect(canvasBackingSize(64, 1.5)).toBe(96)
    expect(canvasBackingSize(64, 2)).toBe(128)
  })

  it('异常 dpr 回退为 1', () => {
    expect(canvasBackingSize(64, 0)).toBe(64)
    expect(canvasBackingSize(64, Number.NaN)).toBe(64)
  })

  it('逻辑坐标映射到物理像素（150% 缩放：64 CSS → 96 物理）', () => {
    expect(clientToBackingPixel(0, 0, 64, 96)).toEqual({ x: 0, y: 0 })
    expect(clientToBackingPixel(10, 20, 64, 96)).toEqual({ x: 15, y: 30 })
    expect(clientToBackingPixel(63.9, 63.9, 64, 96)).toEqual({ x: 95, y: 95 })
  })

  it('125% 缩放映射与越界判定', () => {
    expect(clientToBackingPixel(10, 20, 64, 80)).toEqual({ x: 12, y: 25 })
    expect(clientToBackingPixel(-0.1, 10, 64, 80)).toBeNull()
    expect(clientToBackingPixel(10, -0.1, 64, 80)).toBeNull()
    expect(clientToBackingPixel(64, 10, 64, 80)).toBeNull()
    expect(clientToBackingPixel(10, 64, 64, 80)).toBeNull()
  })
})
