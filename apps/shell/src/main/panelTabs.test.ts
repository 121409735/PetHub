import { describe, expect, it } from 'vitest'
import type { PanelState, PanelTab } from '../shared/ipc'
import { closePanelTab, openPanelTab, panelTabKey, selectPanelTab } from './panelTabs'

function tab(pluginId: string, panelId: string, title = pluginId): PanelTab {
  return { pluginId, panelId, title, props: {} }
}

function stateOf(...tabs: PanelTab[]): PanelState {
  const active = tabs[tabs.length - 1] as PanelTab
  return { ...active, tabs }
}

describe('panelTabs', () => {
  it('首次打开生成含自身的单标签状态', () => {
    const outcome = openPanelTab(null, tab('a', 'main'))
    expect(outcome.added).toBe(true)
    expect(outcome.previous).toBeNull()
    expect(outcome.sameActive).toBe(false)
    expect(outcome.state).toEqual({
      pluginId: 'a',
      panelId: 'main',
      title: 'a',
      props: {},
      tabs: [{ pluginId: 'a', panelId: 'main', title: 'a', props: {} }],
    })
  })

  it('打开其他插件面板时追加标签并激活，旧标签保留', () => {
    const first = openPanelTab(null, tab('a', 'main'))
    const second = openPanelTab(first.state, tab('b', 'main'))
    expect(second.added).toBe(true)
    expect(second.sameActive).toBe(false)
    expect(second.state.pluginId).toBe('b')
    expect(second.state.tabs.map(panelTabKey)).toEqual(['a:main', 'b:main'])
    expect(second.previous?.pluginId).toBe('a')
  })

  it('重复打开同一面板不新增标签，只更新标题与 props 并标记 sameActive', () => {
    const first = openPanelTab(null, tab('a', 'main'))
    const second = openPanelTab(first.state, tab('b', 'main'))
    const again = openPanelTab(second.state, {
      pluginId: 'a',
      panelId: 'main',
      title: 'A2',
      props: { x: 1 },
    })
    expect(again.added).toBe(false)
    expect(again.sameActive).toBe(false)
    expect(again.state.tabs).toHaveLength(2)
    expect(again.state.pluginId).toBe('a')
    expect(again.state.title).toBe('A2')
    expect(again.state.props).toEqual({ x: 1 })
    expect(again.state.tabs[0]?.title).toBe('A2')
    expect(again.previous?.pluginId).toBe('b')

    const same = openPanelTab(again.state, tab('a', 'main', 'A3'))
    expect(same.added).toBe(false)
    expect(same.sameActive).toBe(true)
    expect(same.state.title).toBe('A3')
  })

  it('切换标签只改激活项，标签顺序不变；不存在的标签返回 null', () => {
    const state = stateOf(tab('a', 'main'), tab('b', 'main'))
    const switched = selectPanelTab(state, 'a', 'main')
    expect(switched?.pluginId).toBe('a')
    expect(switched?.tabs.map(panelTabKey)).toEqual(['a:main', 'b:main'])
    expect(selectPanelTab(state, 'a', 'main')).not.toBeNull()
    expect(selectPanelTab(state, 'nope', 'main')).toBeNull()
  })

  it('关闭非激活标签保留当前激活；关闭激活标签切到相邻标签', () => {
    const state = stateOf(tab('a', 'main'), tab('b', 'main'), tab('c', 'main'))

    const closedBackground = closePanelTab(state, 'a', 'main')
    expect(closedBackground?.closed.pluginId).toBe('a')
    expect(closedBackground?.state?.pluginId).toBe('c')
    expect(closedBackground?.state?.tabs.map(panelTabKey)).toEqual(['b:main', 'c:main'])

    const closedActive = closePanelTab(state, 'c', 'main')
    expect(closedActive?.state?.pluginId).toBe('b')
    expect(closedActive?.state?.tabs.map(panelTabKey)).toEqual(['a:main', 'b:main'])

    const closedFirstActive = closePanelTab(
      stateOf(tab('a', 'main'), tab('b', 'main')),
      'b',
      'main',
    )
    expect(closedFirstActive?.state?.pluginId).toBe('a')
  })

  it('关闭最后一个标签返回 state=null；未知标签返回 null', () => {
    const state = stateOf(tab('a', 'main'))
    const closed = closePanelTab(state, 'a', 'main')
    expect(closed?.state).toBeNull()
    expect(closed?.nextActive).toBeNull()
    expect(closed?.closed.pluginId).toBe('a')
    expect(closePanelTab(state, 'a', 'other')).toBeNull()
  })
})
