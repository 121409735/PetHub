import type { PanelState, PanelTab } from '../shared/ipc'

export function panelTabKey(tab: Pick<PanelTab, 'pluginId' | 'panelId'>): string {
  return `${tab.pluginId}:${tab.panelId}`
}

function cloneTab(tab: PanelTab): PanelTab {
  return {
    pluginId: tab.pluginId,
    panelId: tab.panelId,
    title: tab.title,
    props: tab.props,
  }
}

export interface PanelOpenOutcome {
  state: PanelState
  /** 是否新建了标签页；false 表示激活已有标签页并刷新其标题与 props */
  added: boolean
  previous: PanelTab | null
  /** 打开的就是当前已激活的同一个标签页 */
  sameActive: boolean
}

export function openPanelTab(previous: PanelState | null, incoming: PanelTab): PanelOpenOutcome {
  const tab = cloneTab(incoming)
  const tabs = previous?.tabs ?? []
  const key = panelTabKey(tab)
  const exists = tabs.some((item) => panelTabKey(item) === key)
  const nextTabs = exists
    ? tabs.map((item) => (panelTabKey(item) === key ? tab : item))
    : [...tabs, tab]
  const sameActive =
    previous !== null && previous.pluginId === tab.pluginId && previous.panelId === tab.panelId
  return {
    state: { ...tab, tabs: nextTabs },
    added: !exists,
    previous: previous === null ? null : cloneTab(previous),
    sameActive,
  }
}

export function selectPanelTab(
  current: PanelState,
  pluginId: string,
  panelId: string,
): PanelState | null {
  const target = current.tabs.find((tab) => tab.pluginId === pluginId && tab.panelId === panelId)
  if (target === undefined) return null
  if (target.pluginId === current.pluginId && target.panelId === current.panelId) return current
  return { ...cloneTab(target), tabs: current.tabs }
}

export interface PanelCloseOutcome {
  /** null 表示关掉了最后一个标签页，整个面板窗口应关闭 */
  state: PanelState | null
  closed: PanelTab
  nextActive: PanelTab | null
}

export function closePanelTab(
  current: PanelState,
  pluginId: string,
  panelId: string,
): PanelCloseOutcome | null {
  const index = current.tabs.findIndex(
    (tab) => tab.pluginId === pluginId && tab.panelId === panelId,
  )
  if (index < 0) return null
  const closed = current.tabs[index] as PanelTab
  const remaining = current.tabs.filter((_, itemIndex) => itemIndex !== index)
  if (remaining.length === 0) {
    return { state: null, closed, nextActive: null }
  }
  const closedActive = closed.pluginId === current.pluginId && closed.panelId === current.panelId
  const next = closedActive
    ? (remaining[Math.min(index, remaining.length - 1)] as PanelTab)
    : {
        pluginId: current.pluginId,
        panelId: current.panelId,
        title: current.title,
        props: current.props,
      }
  return {
    state: { ...cloneTab(next), tabs: remaining },
    closed,
    nextActive: next,
  }
}
