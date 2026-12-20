import { describe, expect, it } from 'vitest'
import { createPetWindowOptions, PET_SIZE } from './petWindowOptions'

describe('createPetWindowOptions', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 }
  const options = createPetWindowOptions(workArea, 'C:\\preload\\index.js')

  it('透明无边框置顶，不占任务栏、无阴影', () => {
    expect(options.frame).toBe(false)
    expect(options.transparent).toBe(true)
    expect(options.backgroundColor).toBe('#00000000')
    expect(options.hasShadow).toBe(false)
    expect(options.alwaysOnTop).toBe(true)
    expect(options.skipTaskbar).toBe(true)
  })

  it('尺寸为 256 并贴工作区右下角', () => {
    expect(options.width).toBe(PET_SIZE)
    expect(options.height).toBe(PET_SIZE)
    expect(options.x).toBe(1664)
    expect(options.y).toBe(784)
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
