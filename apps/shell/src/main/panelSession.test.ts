import { describe, expect, it } from 'vitest'
import { PanelSession } from './panelSession'
import { layoutPanelForPet } from './panelLayout'
import { PANEL_SIZE, type PanelState } from '../shared/ipc'
import type { Rect } from './overlayLayout'
import type { WorkArea } from './placement'

const WORK_AREA: WorkArea = { x: 0, y: 0, width: 1920, height: 1040 }
const PET_RECT: Rect = { x: 1780, y: 880, width: 128, height: 128 }

const STATE_A: PanelState = {
  pluginId: 'echo',
  panelId: 'main',
  title: 'Echo',
  props: { a: 1 },
  tabs: [{ pluginId: 'echo', panelId: 'main', title: 'Echo', props: { a: 1 } }],
}
const STATE_B: PanelState = {
  pluginId: 'demo',
  panelId: 'main',
  title: 'Demo',
  props: {},
  tabs: [{ pluginId: 'demo', panelId: 'main', title: 'Demo', props: {} }],
}

describe('PanelSession', () => {
  it('首次打开计算布局并保存弹出前宠物位置', () => {
    const session = new PanelSession()
    expect(session.isOpen).toBe(false)

    const expected = layoutPanelForPet(PET_RECT, PANEL_SIZE, WORK_AREA)
    const result = session.open(STATE_A, PET_RECT, WORK_AREA)

    expect(result.kind).toBe('opened')
    if (result.kind === 'opened') {
      expect(result.layout).toEqual(expected)
    }
    expect(session.isOpen).toBe(true)
    expect(session.current?.current).toEqual(STATE_A)
    expect(session.current?.prePanelRect).toEqual(PET_RECT)
    expect(session.current?.panelRect).toEqual(expected.panel)
    expect(session.current?.petRect).toEqual(expected.pet)
  })

  it('重复打开替换当前面板并保留最早的弹出前坐标', () => {
    const session = new PanelSession()
    session.open(STATE_A, PET_RECT, WORK_AREA)
    const first = session.current

    const result = session.open(STATE_B, PET_RECT, WORK_AREA)

    expect(result.kind).toBe('replaced')
    expect(result.session.current).toEqual(STATE_B)
    expect(result.session.prePanelRect).toEqual(PET_RECT)
    expect(result.session.panelRect).toEqual(first?.panelRect)
    expect(result.session.petRect).toEqual(first?.petRect)
    expect(result.kind === 'replaced' && result.layout).toBeUndefined()
  })

  it('替换面板尺寸不同时保留左上角、钳制进工作区并重新吸附宠物', () => {
    const session = new PanelSession()
    session.open(STATE_A, PET_RECT, WORK_AREA)
    const first = session.current

    const result = session.open(STATE_B, PET_RECT, WORK_AREA, { width: 520, height: 600 })

    expect(result.kind).toBe('replaced')
    if (result.kind !== 'replaced') return
    expect(result.layout).toEqual({
      panel: { x: 1400, y: 440, width: 520, height: 600 },
      pet: { x: 1596, y: 320, width: 128, height: 128 },
    })
    expect(result.session.panelRect).toEqual(result.layout?.panel)
    expect(result.session.petRect).toEqual(result.layout?.pet)
    expect(result.session.panelRect.x).not.toBe(first?.panelRect.x)
  })

  it('关闭返回会话信息并清空，二次关闭返回 null', () => {
    const session = new PanelSession()
    session.open(STATE_A, PET_RECT, WORK_AREA)
    const closed = session.close()

    expect(closed?.prePanelRect).toEqual(PET_RECT)
    expect(closed?.current).toEqual(STATE_A)
    expect(session.isOpen).toBe(false)
    expect(session.current).toBeNull()
    expect(session.close()).toBeNull()
  })

  it('拖拽后同步 panelRect，关闭与替换时保留最新位置', () => {
    const session = new PanelSession()
    session.open(STATE_A, PET_RECT, WORK_AREA)
    const moved: Rect = { x: 400, y: 200, width: 360, height: 420 }

    session.setPanelRect(moved)

    expect(session.current?.panelRect).toEqual(moved)

    const replaced = session.open(STATE_B, PET_RECT, WORK_AREA)
    expect(replaced.session.panelRect).toEqual(moved)

    const closed = session.close()
    expect(closed?.panelRect).toEqual(moved)
  })

  it('未打开面板时 setPanelRect 不产生会话', () => {
    const session = new PanelSession()
    session.setPanelRect({ x: 10, y: 10, width: 360, height: 420 })
    expect(session.isOpen).toBe(false)
    expect(session.current).toBeNull()
  })

  it('关闭后重新打开重新计算布局', () => {
    const session = new PanelSession()
    session.open(STATE_A, PET_RECT, WORK_AREA)
    session.close()

    const movedPet: Rect = { x: 40, y: 40, width: 128, height: 128 }
    const result = session.open(STATE_B, movedPet, WORK_AREA)
    expect(result.kind).toBe('opened')
    expect(result.session.prePanelRect).toEqual(movedPet)
    expect(result.session.panelRect.x).toBe(movedPet.x + movedPet.width + 8)
  })
})
