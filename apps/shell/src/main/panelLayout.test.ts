import { describe, expect, it } from 'vitest'
import {
  clampPanelToWorkArea,
  dockPetUnderPanel,
  layoutPanelForPet,
  PANEL_PET_OVERLAP,
} from './panelLayout'
import type { Size } from '../shared/ipc'
import type { Rect } from './overlayLayout'
import type { WorkArea } from './placement'

const WORK_AREA: WorkArea = { x: 0, y: 0, width: 1920, height: 1040 }
const PANEL: Size = { width: 360, height: 420 }
const PET: Size = { width: 128, height: 128 }
const PEEK_OVERLAP = 8

function rect(p: { x: number; y: number }, size: Size): Rect {
  return { x: p.x, y: p.y, width: size.width, height: size.height }
}

describe('layoutPanelForPet 锚定几何', () => {
  it('宠物在右下角时面板向左弹出并对齐底部，宠物趴在面板顶边居中', () => {
    const pet = rect({ x: 1780, y: 880 }, PET)
    const result = layoutPanelForPet(pet, PANEL, WORK_AREA, 8)

    expect(result.panel).toEqual({ x: 1412, y: 588, width: 360, height: 420 })
    expect(result.panel.x + result.panel.width + 8).toBe(pet.x)
    expect(result.pet).toEqual({ x: 1528, y: 468, width: 128, height: 128 })
    expect(result.pet.y + result.pet.height).toBe(result.panel.y + PEEK_OVERLAP)
  })

  it('宠物在左下角时面板向右弹出', () => {
    const pet = rect({ x: 10, y: 880 }, PET)
    const result = layoutPanelForPet(pet, PANEL, WORK_AREA, 8)

    expect(result.panel.x).toBe(pet.x + pet.width + 8)
    expect(result.pet.x + result.pet.width / 2).toBe(result.panel.x + result.panel.width / 2)
    expect(result.pet.y + result.pet.height).toBe(result.panel.y + PEEK_OVERLAP)
    expect(result.panel.y + result.panel.height).toBe(pet.y + pet.height)
  })

  it('宠物在左上角时面板不越出工作区顶部，宠物贴近工作区顶部', () => {
    const pet = rect({ x: 0, y: 0 }, PET)
    const result = layoutPanelForPet(pet, PANEL, WORK_AREA, 8)

    expect(result.panel.x).toBeGreaterThanOrEqual(WORK_AREA.x)
    expect(result.panel.y).toBe(128)
    expect(result.pet.y).toBe(PEEK_OVERLAP)
    expect(result.pet.y + result.pet.height).toBe(result.panel.y + PEEK_OVERLAP)
  })

  it('面板始终完整落在工作区内且不覆盖宠物', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: WORK_AREA.width - PET.width, y: 0 },
      { x: 0, y: WORK_AREA.height - PET.height },
      { x: WORK_AREA.width - PET.width, y: WORK_AREA.height - PET.height },
      { x: 900, y: 450 },
    ]
    for (const corner of corners) {
      const pet = rect(corner, PET)
      const result = layoutPanelForPet(pet, PANEL, WORK_AREA, 8)
      expect(result.panel.x).toBeGreaterThanOrEqual(WORK_AREA.x)
      expect(result.panel.y).toBeGreaterThanOrEqual(WORK_AREA.y)
      expect(result.panel.x + result.panel.width).toBeLessThanOrEqual(WORK_AREA.x + WORK_AREA.width)
      expect(result.panel.y + result.panel.height).toBeLessThanOrEqual(
        WORK_AREA.y + WORK_AREA.height,
      )
      expect(result.pet.y + result.pet.height).toBe(result.panel.y + PEEK_OVERLAP)
      expect(result.pet.x).toBeGreaterThanOrEqual(WORK_AREA.x)
      expect(result.pet.x + result.pet.width).toBeLessThanOrEqual(WORK_AREA.x + WORK_AREA.width)
    }
  })

  it('工作区窄于面板时退回贴边，宠物仍停在面板顶边', () => {
    const narrow: WorkArea = { x: 100, y: 50, width: 400, height: 800 }
    const pet = rect({ x: 340, y: 600 }, PET)
    const result = layoutPanelForPet(pet, PANEL, narrow, 8)

    expect(result.panel.x).toBe(100)
    expect(result.panel.x + result.panel.width).toBeLessThanOrEqual(500)
    expect(result.pet.y + result.pet.height).toBe(result.panel.y + PEEK_OVERLAP)
    expect(result.pet.x).toBeGreaterThanOrEqual(narrow.x)
  })

  it('工作区高度不足以容纳面板加宠物时面板退回工作区顶部，宠物 clamp 在工作区内', () => {
    const short: WorkArea = { x: 0, y: 0, width: 1200, height: 300 }
    const pet = rect({ x: 900, y: 150 }, PET)
    const result = layoutPanelForPet(pet, PANEL, short, 8)

    expect(result.panel.y).toBe(0)
    expect(result.pet.y).toBe(0)
  })
})

describe('dockPetUnderPanel 换尺寸后重新趴面板', () => {
  const panel: Rect = { x: 1000, y: 400, width: 360, height: 420 }

  it('宠物底部仍压在面板顶边并水平居中', () => {
    const docked = dockPetUnderPanel(panel, { width: 180, height: 220 }, WORK_AREA)
    expect(docked.width).toBe(180)
    expect(docked.height).toBe(220)
    expect(docked.y + docked.height).toBe(panel.y + PANEL_PET_OVERLAP)
    expect(docked.x + docked.width / 2).toBe(panel.x + panel.width / 2)
  })

  it('面板贴近工作区顶部时宠物被钳制在工作区内', () => {
    const topPanel: Rect = { x: 1000, y: 10, width: 360, height: 420 }
    const docked = dockPetUnderPanel(topPanel, { width: 180, height: 220 }, WORK_AREA)
    expect(docked.y).toBe(WORK_AREA.y)
    expect(docked.y + docked.height).toBeLessThanOrEqual(WORK_AREA.y + WORK_AREA.height)
  })
})

describe('clampPanelToWorkArea 拖拽后收回工作区', () => {
  it('完整落在工作区内时原样返回坐标', () => {
    const panel: Rect = { x: 760, y: 400, width: 360, height: 420 }
    expect(clampPanelToWorkArea(panel, WORK_AREA)).toEqual(panel)
  })

  it('左侧和顶部越界时贴回工作区原点', () => {
    const panel: Rect = { x: -120, y: -60, width: 360, height: 420 }
    const clamped = clampPanelToWorkArea(panel, WORK_AREA)
    expect(clamped.x).toBe(WORK_AREA.x)
    expect(clamped.y).toBe(WORK_AREA.y)
    expect(clamped.width).toBe(panel.width)
    expect(clamped.height).toBe(panel.height)
  })

  it('右侧和底部越界时贴回工作区边界', () => {
    const panel: Rect = { x: 1800, y: 900, width: 360, height: 420 }
    const clamped = clampPanelToWorkArea(panel, WORK_AREA)
    expect(clamped.x).toBe(WORK_AREA.x + WORK_AREA.width - panel.width)
    expect(clamped.y).toBe(WORK_AREA.y + WORK_AREA.height - panel.height)
  })

  it('负数原点的副屏工作区按副屏边界钳制', () => {
    const leftScreen: WorkArea = { x: -1920, y: -200, width: 1920, height: 1040 }
    const panel: Rect = { x: -2400, y: 600, width: 360, height: 420 }
    const clamped = clampPanelToWorkArea(panel, leftScreen)
    expect(clamped.x).toBe(leftScreen.x)
    expect(clamped.y).toBe(leftScreen.y + leftScreen.height - panel.height)
  })
})
