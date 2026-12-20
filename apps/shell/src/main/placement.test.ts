import { describe, expect, it } from 'vitest'
import {
  clampToWorkArea,
  placeBottomRight,
  resolvePetPosition,
  workAreaAt,
  type WorkArea,
} from './placement'

const primary: WorkArea = { x: 0, y: 0, width: 1920, height: 1040 }
const leftScreen: WorkArea = { x: -1920, y: 0, width: 1920, height: 1040 }
const pet = { width: 64, height: 64 }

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

describe('clampToWorkArea', () => {
  it('超出左右上下边界都钳制回工作区', () => {
    expect(clampToWorkArea({ x: -100, y: 50 }, primary, pet)).toEqual({ x: 0, y: 50 })
    expect(clampToWorkArea({ x: 5000, y: 50 }, primary, pet)).toEqual({ x: 1856, y: 50 })
    expect(clampToWorkArea({ x: 50, y: -10 }, primary, pet)).toEqual({ x: 50, y: 0 })
    expect(clampToWorkArea({ x: 50, y: 3000 }, primary, pet)).toEqual({ x: 50, y: 976 })
  })

  it('工作区内原样保留', () => {
    expect(clampToWorkArea({ x: 500, y: 600 }, primary, pet)).toEqual({ x: 500, y: 600 })
  })
})

describe('workAreaAt', () => {
  it('点在哪个屏就属于哪个屏，越界落到最近的屏', () => {
    const all = [primary, leftScreen]
    expect(workAreaAt({ x: 100, y: 100 }, primary, all)).toBe(primary)
    expect(workAreaAt({ x: -1500, y: 100 }, primary, all)).toBe(leftScreen)
    expect(workAreaAt({ x: -2000, y: 100 }, primary, all)).toBe(leftScreen)
    expect(workAreaAt({ x: 9000, y: 100 }, primary, all)).toBe(primary)
  })
})

describe('resolvePetPosition', () => {
  it('无保存位置回退主屏右下角', () => {
    expect(resolvePetPosition(undefined, primary, [primary], pet)).toEqual({ x: 1856, y: 976 })
    expect(resolvePetPosition(null, primary, [primary], pet)).toEqual({ x: 1856, y: 976 })
  })

  it('有合法保存位置原样恢复', () => {
    expect(resolvePetPosition({ x: 300, y: 400 }, primary, [primary], pet)).toEqual({
      x: 300,
      y: 400,
    })
  })

  it('保存位置越出工作区（分辨率变化）时钳制回来', () => {
    expect(resolvePetPosition({ x: 3800, y: 2000 }, primary, [primary], pet)).toEqual({
      x: 1856,
      y: 976,
    })
  })

  it('副屏上的位置保留在副屏并按其工作区钳制', () => {
    const all = [primary, leftScreen]
    expect(resolvePetPosition({ x: -1000, y: 200 }, primary, all, pet)).toEqual({
      x: -1000,
      y: 200,
    })
    expect(resolvePetPosition({ x: -10, y: 200 }, primary, all, pet)).toEqual({ x: -64, y: 200 })
  })

  it('非有限数保存值回退默认位置', () => {
    expect(resolvePetPosition({ x: Number.NaN, y: 10 }, primary, [primary], pet)).toEqual({
      x: 1856,
      y: 976,
    })
  })
})
