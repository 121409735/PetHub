import { describe, expect, it } from 'vitest'
import { panelSwitchEvents } from './panelEvents'

describe('panelSwitchEvents', () => {
  it('首次打开只发 panelOpen', () => {
    expect(panelSwitchEvents(null, { pluginId: 'a', panelId: 'main' })).toEqual([
      { type: 'panelOpen', pluginId: 'a', panelId: 'main' },
    ])
  })

  it('重复打开同一面板只发 panelOpen', () => {
    const id = { pluginId: 'a', panelId: 'main' }
    expect(panelSwitchEvents(id, id)).toEqual([
      { type: 'panelOpen', pluginId: 'a', panelId: 'main' },
    ])
  })

  it('同插件切换 panelId 时先关旧面板再开新面板', () => {
    expect(
      panelSwitchEvents({ pluginId: 'a', panelId: 'main' }, { pluginId: 'a', panelId: 'detail' }),
    ).toEqual([
      { type: 'panelClose', pluginId: 'a', panelId: 'main' },
      { type: 'panelOpen', pluginId: 'a', panelId: 'detail' },
    ])
  })

  it('换成另一个插件的面板时先给旧插件补发 panelClose', () => {
    expect(
      panelSwitchEvents({ pluginId: 'a', panelId: 'main' }, { pluginId: 'b', panelId: 'main' }),
    ).toEqual([
      { type: 'panelClose', pluginId: 'a', panelId: 'main' },
      { type: 'panelOpen', pluginId: 'b', panelId: 'main' },
    ])
  })
})
