import { describe, expect, it } from 'vitest'
import { createPetWindowOptions, PET_SIZE } from './petWindowOptions'

describe('createPetWindowOptions', () => {
  const options = createPetWindowOptions({ x: 1856, y: 976 }, 'C:\\preload\\index.js')

  it('透明无边框置顶，不占任务栏、无阴影', () => {
    expect(options.frame).toBe(false)
    expect(options.transparent).toBe(true)
    expect(options.backgroundColor).toBe('#00000000')
    expect(options.hasShadow).toBe(false)
    expect(options.alwaysOnTop).toBe(true)
    expect(options.skipTaskbar).toBe(true)
  })

  it('默认尺寸为 PET_SIZE 并按传入落位坐标创建', () => {
    expect(options.width).toBe(PET_SIZE)
    expect(options.height).toBe(PET_SIZE)
    expect(options.x).toBe(1856)
    expect(options.y).toBe(976)
  })

  it('支持按形象 sizeHint 指定尺寸', () => {
    const sized = createPetWindowOptions({ x: 0, y: 0 }, 'C:\\preload\\index.js', {
      width: 180,
      height: 220,
    })
    expect(sized.width).toBe(180)
    expect(sized.height).toBe(220)
  })

  it('不可缩放 / 最大化 / 最小化 / 全屏，创建时不立即显示', () => {
    expect(options.resizable).toBe(false)
    expect(options.maximizable).toBe(false)
    expect(options.minimizable).toBe(false)
    expect(options.fullscreenable).toBe(false)
    expect(options.show).toBe(false)
  })

  it('挂载 preload', () => {
    expect(options.webPreferences?.preload).toBe('C:\\preload\\index.js')
  })
})
