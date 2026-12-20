import { describe, expect, it } from 'vitest'
import { placeBottomRight } from './placement'

describe('placeBottomRight', () => {
  it('1920×1080 工作区（扣任务栏后 1920×1040）贴右下', () => {
    expect(
      placeBottomRight({ x: 0, y: 0, width: 1920, height: 1040 }, { width: 256, height: 256 }),
    ).toEqual({
      x: 1664,
      y: 784,
    })
  })

  it('高分辨率 3840×2160 工作区（扣任务栏后 3840×2120）贴右下', () => {
    expect(
      placeBottomRight({ x: 0, y: 0, width: 3840, height: 2120 }, { width: 256, height: 256 }),
    ).toEqual({
      x: 3584,
      y: 1864,
    })
  })

  it('负坐标副屏（左侧 -1920）同样贴该屏右下', () => {
    expect(
      placeBottomRight({ x: -1920, y: 0, width: 1920, height: 1040 }, { width: 256, height: 256 }),
    ).toEqual({
      x: -256,
      y: 784,
    })
  })

  it('工作区原点非零时以工作区右下角为基准', () => {
    expect(
      placeBottomRight({ x: 100, y: 50, width: 800, height: 600 }, { width: 256, height: 256 }),
    ).toEqual({
      x: 644,
      y: 394,
    })
  })
})
