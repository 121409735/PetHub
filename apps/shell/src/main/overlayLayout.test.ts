import { describe, expect, it } from 'vitest'
import { BUBBLE_SIZE, CONTEXT_MENU_SIZE } from '../shared/ipc'
import { WHEEL_MENU_SIZE } from '../shared/wheelMenu'
import { layoutBubble, layoutContextMenu, layoutWheel } from './overlayLayout'

const workArea = { x: 0, y: 0, width: 1920, height: 1040 }

describe('layoutBubble', () => {
  it('默认在宠物上方居中展开，窗口矩形包住宠物与气泡', () => {
    const pet = { x: 1856, y: 976, width: 64, height: 64 }
    const res = layoutBubble(pet, BUBBLE_SIZE, workArea)
    expect(res.overlayOffset).toEqual({ x: 0, y: 0 })
    expect(res.petOffset).toEqual({ x: 136, y: 60 })
    expect(res.windowRect).toEqual({ x: 1720, y: 916, width: 200, height: 124 })
  })

  it('靠近屏幕顶部时翻转到宠物下方', () => {
    const pet = { x: 600, y: 10, width: 64, height: 64 }
    const res = layoutBubble(pet, BUBBLE_SIZE, workArea)
    expect(res.overlayOffset).toEqual({ x: 0, y: 68 })
    expect(res.petOffset).toEqual({ x: 68, y: 0 })
    expect(res.windowRect).toEqual({ x: 532, y: 10, width: 200, height: 124 })
  })

  it('贴左右边缘时气泡横向钳制在工作区内', () => {
    const left = layoutBubble({ x: 0, y: 500, width: 64, height: 64 }, BUBBLE_SIZE, workArea)
    expect(left.windowRect.x).toBe(0)
    expect(left.overlayOffset.x).toBe(0)
    expect(left.petOffset.x).toBe(0)
    const right = layoutBubble({ x: 1856, y: 500, width: 64, height: 64 }, BUBBLE_SIZE, workArea)
    expect(right.windowRect.x + right.overlayOffset.x + BUBBLE_SIZE.width).toBe(1920)
  })
})

describe('layoutContextMenu', () => {
  it('优先在宠物右侧展开', () => {
    const pet = { x: 600, y: 500, width: 64, height: 64 }
    const res = layoutContextMenu(pet, CONTEXT_MENU_SIZE, workArea)
    expect(res.overlayOffset).toEqual({ x: 72, y: 0 })
    expect(res.petOffset).toEqual({ x: 0, y: 0 })
    expect(res.windowRect).toEqual({
      x: 600,
      y: 500,
      width: 64 + 8 + CONTEXT_MENU_SIZE.width,
      height: CONTEXT_MENU_SIZE.height,
    })
  })

  it('右侧放不下时翻到左侧', () => {
    const pet = { x: 1856, y: 976, width: 64, height: 64 }
    const res = layoutContextMenu(pet, CONTEXT_MENU_SIZE, workArea)
    expect(res.overlayOffset.x).toBe(0)
    expect(res.petOffset.x).toBe(CONTEXT_MENU_SIZE.width + 8)
    expect(res.windowRect.x).toBe(1856 - 8 - CONTEXT_MENU_SIZE.width)
    expect(res.windowRect.x + res.windowRect.width).toBeLessThanOrEqual(1920)
  })

  it('底部放不下时纵向钳制在工作区内', () => {
    const pet = { x: 600, y: 976, width: 64, height: 64 }
    const res = layoutContextMenu(pet, CONTEXT_MENU_SIZE, workArea)
    expect(res.windowRect.y + res.windowRect.height).toBeLessThanOrEqual(1040)
    expect(res.petOffset.y).toBeGreaterThan(0)
  })
})

describe('layoutWheel', () => {
  it('居中包住宠物，轮盘中心即覆盖层中心', () => {
    const pet = { x: 800, y: 500, width: 64, height: 64 }
    const res = layoutWheel(pet, WHEEL_MENU_SIZE, workArea)
    expect(res.overlayOffset).toEqual({ x: 0, y: 0 })
    expect(res.petOffset).toEqual({ x: 180 - 32, y: 180 - 32 })
    expect(res.windowRect).toEqual({
      x: 800 - 180 + 32,
      y: 500 - 180 + 32,
      width: WHEEL_MENU_SIZE.width,
      height: WHEEL_MENU_SIZE.height,
    })
  })

  it('宠物贴屏幕边缘时轮盘钳制在工作区内且仍包住宠物', () => {
    const pet = { x: 0, y: 976, width: 64, height: 64 }
    const res = layoutWheel(pet, WHEEL_MENU_SIZE, workArea)
    expect(res.overlayOffset).toEqual({ x: 0, y: 0 })
    expect(res.petOffset).toEqual({ x: 0, y: 296 })
    expect(res.windowRect.x).toBe(0)
    expect(res.windowRect.y + res.windowRect.height).toBeLessThanOrEqual(1040)
  })
})
