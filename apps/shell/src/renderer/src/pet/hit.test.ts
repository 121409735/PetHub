import { describe, expect, it } from 'vitest'
import { ALPHA_HIT_THRESHOLD, isHitAtPixel, type PixelBuffer } from './hit'

function makePixels(width: number, height: number, alphas: number[]): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4)
  alphas.forEach((alpha, i) => {
    data[i * 4 + 3] = alpha
  })
  return { width, height, data }
}

describe('alpha 命中检测', () => {
  // 3×3：外圈不透明、中心是空洞（模拟双腿间透明缝隙）
  const ring = makePixels(3, 3, [255, 255, 255, 255, 0, 255, 255, 255, 255])

  it('实心像素命中', () => {
    expect(isHitAtPixel(ring, 0, 0)).toBe(true)
    expect(isHitAtPixel(ring, 2, 2)).toBe(true)
  })

  it('空洞像素不命中', () => {
    expect(isHitAtPixel(ring, 1, 1)).toBe(false)
  })

  it('边缘半透明像素按阈值判定', () => {
    const edge = makePixels(2, 1, [ALPHA_HIT_THRESHOLD - 1, ALPHA_HIT_THRESHOLD])
    expect(isHitAtPixel(edge, 0, 0)).toBe(false)
    expect(isHitAtPixel(edge, 1, 0)).toBe(true)
    expect(isHitAtPixel(edge, 1, 0, 128)).toBe(false)
    expect(isHitAtPixel(makePixels(1, 1, [128]), 0, 0, 128)).toBe(true)
  })

  it('越界或非整数坐标返回 false', () => {
    expect(isHitAtPixel(ring, -1, 0)).toBe(false)
    expect(isHitAtPixel(ring, 0, -1)).toBe(false)
    expect(isHitAtPixel(ring, 3, 0)).toBe(false)
    expect(isHitAtPixel(ring, 0, 3)).toBe(false)
    expect(isHitAtPixel(ring, 1.5, 0)).toBe(false)
  })
})
