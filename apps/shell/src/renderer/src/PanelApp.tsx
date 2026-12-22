import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import type {
  ClipboardEntry,
  PanelAvatarApi,
  PanelCommandsApi,
  PanelHttpRequest,
  PanelHttpResponse,
  PanelPluginsApi,
  PanelState,
  PanelStorageApi,
  PanelTab,
} from '../../shared/ipc'

const TOAST_DURATION_MS = 1800

interface PanelComponentProps {
  props: Record<string, unknown>
  close(): void
  toast(message: string): void
  say(message: string): void
  send(action: string, payload?: unknown): Promise<unknown>
  clipboard: {
    writeText(text: string): Promise<void>
    readText(): Promise<string>
    history(): Promise<ClipboardEntry[]>
    remove(id: string): Promise<void>
    clear(): Promise<void>
    onChange(listener: (entry: ClipboardEntry) => void): () => void
  }
  storage: PanelStorageApi
  http: {
    request(request: PanelHttpRequest | string): Promise<PanelHttpResponse>
  }
  plugins: PanelPluginsApi
  avatar: PanelAvatarApi
  commands: PanelCommandsApi
}

interface TabHost {
  clipboard: PanelComponentProps['clipboard']
  storage: PanelComponentProps['storage']
  http: PanelComponentProps['http']
  plugins: PanelComponentProps['plugins']
  avatar: PanelComponentProps['avatar']
  commands: PanelComponentProps['commands']
  say(message: string): void
  send(action: string, payload?: unknown): Promise<unknown>
}

const hostCache = new Map<string, TabHost>()

function createTabHost(pluginId: string): TabHost {
  return {
    clipboard: {
      writeText: (text) => window.petPanel.writeClipboard(text),
      readText: () => window.petPanel.readClipboard(),
      history: () => window.petPanel.clipboardHistory(),
      remove: (id) => window.petPanel.removeClipboardEntry(id),
      clear: () => window.petPanel.clearClipboardHistory(),
      onChange: (listener) => window.petPanel.onClipboardChange(listener),
    },
    storage: {
      get: <T = unknown,>(key: string) => window.petPanel.storage.get<T>(key, pluginId),
      set: (key, value) => window.petPanel.storage.set(key, value, pluginId),
      remove: (key) => window.petPanel.storage.remove(key, pluginId),
    },
    http: {
      request: (request) => window.petPanel.httpRequest(request, pluginId),
    },
    plugins: {
      list: () => window.petPanel.plugins.list(pluginId),
      setEnabled: (id, enabled) => window.petPanel.plugins.setEnabled(id, enabled, pluginId),
      reveal: (id) => window.petPanel.plugins.reveal(id, pluginId),
      errors: () => window.petPanel.plugins.errors(pluginId),
      logs: () => window.petPanel.plugins.logs(pluginId),
      templates: () => window.petPanel.plugins.templates(pluginId),
      scaffold: (input) => window.petPanel.plugins.scaffold(input, pluginId),
      installFromFolder: () => window.petPanel.plugins.installFromFolder(pluginId),
    },
    avatar: {
      list: () => window.petPanel.avatar.list(),
      active: () => window.petPanel.avatar.active(),
      activate: (id) => window.petPanel.avatar.activate(id, pluginId),
      revealFolder: () => window.petPanel.avatar.revealFolder(),
      onChanged: (listener) => window.petPanel.avatar.onChanged(listener),
    },
    commands: {
      list: () => window.petPanel.commands.list(),
      run: (id) => window.petPanel.commands.run(id),
    },
    say: (message) => {
      void window.petPanel.say(message, pluginId)
    },
    send: (action, payload) => window.petPanel.sendToPlugin(action, payload, pluginId),
  }
}

function getTabHost(pluginId: string): TabHost {
  let host = hostCache.get(pluginId)
  if (host === undefined) {
    host = createTabHost(pluginId)
    hostCache.set(pluginId, host)
  }
  return host
}

interface LoadedPanel {
  key: string
  Component: ComponentType<PanelComponentProps> | null
  error: string | null
}

interface BoundaryProps {
  children: ReactNode
}

interface BoundaryState {
  message: string | null
}

class PanelErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { message: null }

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { message: error instanceof Error ? error.message : String(error) }
  }

  render() {
    if (this.state.message !== null) {
      return <div className="panel-error">面板渲染出错：{this.state.message}</div>
    }
    return this.props.children
  }
}

interface PluginBundleGlobal {
  __petPluginBundle?: unknown
}

function extractPanelComponent(
  bundle: unknown,
  panelId: string,
): ComponentType<PanelComponentProps> | null {
  if (typeof bundle !== 'object' || bundle === null) return null
  const mod = bundle as { default?: unknown }
  const definition = (mod.default ?? mod) as { panels?: Record<string, unknown> }
  if (typeof definition !== 'object' || definition === null) return null
  const panels = definition.panels
  if (typeof panels !== 'object' || panels === null) return null
  const component = panels[panelId]
  return typeof component === 'function' ? (component as ComponentType<PanelComponentProps>) : null
}

function panelKey(tab: Pick<PanelTab, 'pluginId' | 'panelId'>): string {
  return `${tab.pluginId}:${tab.panelId}`
}

let loadChain: Promise<void> = Promise.resolve()

/**
 * 插件面板脚本通过全局 __petPluginBundle 注册组件，并发加载会互相覆盖；
 * 用队列串行加载，每个脚本 onload 后立即取出组件再加载下一个。
 */
function loadPanelComponent(
  pluginId: string,
  panelId: string,
  rev: number,
): Promise<Omit<LoadedPanel, 'key'>> {
  const run = (): Promise<Omit<LoadedPanel, 'key'>> =>
    new Promise((resolve) => {
      const boot = globalThis as PluginBundleGlobal
      boot.__petPluginBundle = undefined
      const script = document.createElement('script')
      script.src = `pethub-plugin://panel/${encodeURIComponent(pluginId)}/panel.js?rev=${rev}`
      script.async = true
      const finish = (result: Omit<LoadedPanel, 'key'>): void => {
        script.remove()
        resolve(result)
      }
      script.onload = () => {
        const Component = extractPanelComponent(boot.__petPluginBundle, panelId)
        if (Component !== null) {
          finish({ Component, error: null })
        } else {
          finish({ Component: null, error: `插件 ${pluginId} 未提供面板「${panelId}」` })
        }
      }
      script.onerror = () => {
        finish({ Component: null, error: `无法加载插件 ${pluginId} 的面板脚本` })
      }
      document.body.appendChild(script)
    })
  const result = loadChain.then(run, run)
  loadChain = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

interface PanelTabPaneProps {
  tab: PanelTab
  active: boolean
  reloadSeq: number
  toast(message: string): void
  onClose(): void
}

function PanelTabPane({ tab, active, reloadSeq, toast, onClose }: PanelTabPaneProps) {
  const key = `${panelKey(tab)}:${reloadSeq}`
  const [loaded, setLoaded] = useState<LoadedPanel>({ key: '', Component: null, error: null })

  useEffect(() => {
    let cancelled = false
    setLoaded({ key, Component: null, error: null })
    void loadPanelComponent(tab.pluginId, tab.panelId, reloadSeq).then((result) => {
      if (!cancelled) setLoaded({ key, ...result })
    })
    return () => {
      cancelled = true
    }
  }, [tab.pluginId, tab.panelId, reloadSeq, key])

  const ready = loaded.key === key
  const Active = ready ? loaded.Component : null
  const error = ready ? loaded.error : null
  const host = getTabHost(tab.pluginId)

  return (
    <div className="panel-tab-pane" role="tabpanel" hidden={!active}>
      {error !== null ? (
        <div className="panel-error">{error}</div>
      ) : Active !== null ? (
        <PanelErrorBoundary key={key}>
          <Active
            props={tab.props}
            close={onClose}
            toast={toast}
            say={host.say}
            send={host.send}
            clipboard={host.clipboard}
            storage={host.storage}
            http={host.http}
            plugins={host.plugins}
            avatar={host.avatar}
            commands={host.commands}
          />
        </PanelErrorBoundary>
      ) : (
        <div className="panel-loading">加载中…</div>
      )}
    </div>
  )
}

export function PanelApp() {
  const [state, setState] = useState<PanelState | null>(null)
  const [toastText, setToastText] = useState<string | null>(null)
  const [reloadSeq, setReloadSeq] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [fade, setFade] = useState({ left: false, right: false })
  const stateRef = useRef<PanelState | null>(null)
  const menuOpenRef = useRef(false)
  const toastTimer = useRef<number | null>(null)
  const dragging = useRef(false)
  const resizing = useRef(false)
  const lastWheelAt = useRef(0)
  const tabsRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const activeTabRef = useRef<HTMLSpanElement>(null)
  stateRef.current = state
  menuOpenRef.current = menuOpen

  const showToast = useCallback((message: string): void => {
    setToastText(message)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null
      setToastText(null)
    }, TOAST_DURATION_MS)
  }, [])

  useEffect(() => {
    let cancelled = false
    const panel = window.petPanel
    void panel.getPanelState().then((next) => {
      if (!cancelled && next !== null) setState(next)
    })
    const offState = panel.onPanelState((next) => {
      setState(next)
      setToastText(null)
    })
    const offToast = panel.onToast((message) => showToast(message))
    const offReload = panel.onReload(() => {
      setToastText(null)
      setReloadSeq((value) => value + 1)
      void panel.getPanelState().then((next) => {
        if (!cancelled && next !== null) setState(next)
      })
    })
    const onKeyDown = (event: KeyboardEvent): void => {
      const current = stateRef.current
      if (event.key === 'Escape') {
        if (menuOpenRef.current) {
          setMenuOpen(false)
          return
        }
        if (current === null) panel.closePanel()
        else panel.closeTab(current.pluginId, current.panelId)
        return
      }
      if (current === null) return
      if (event.ctrlKey && event.key === 'Tab') {
        event.preventDefault()
        if (current.tabs.length < 2) return
        const index = current.tabs.findIndex(
          (tab) => tab.pluginId === current.pluginId && tab.panelId === current.panelId,
        )
        const step = event.shiftKey ? -1 : 1
        const next = current.tabs[(index + step + current.tabs.length) % current.tabs.length]
        if (next !== undefined) panel.selectTab(next.pluginId, next.panelId)
        return
      }
      if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        panel.closeTab(current.pluginId, current.panelId)
      }
    }
    const endDrag = (): void => {
      if (!dragging.current) return
      dragging.current = false
      panel.endDrag()
    }
    const endResize = (): void => {
      if (!resizing.current) return
      resizing.current = false
      panel.endResize()
    }
    const releasePointers = (): void => {
      endDrag()
      endResize()
    }
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      const now = performance.now()
      if (now - lastWheelAt.current < 60) return
      lastWheelAt.current = now
      panel.zoom(event.deltaY < 0 ? 0.1 : -0.1)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('mouseup', releasePointers)
    window.addEventListener('blur', releasePointers)
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      cancelled = true
      offState()
      offToast()
      offReload()
      releasePointers()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('mouseup', releasePointers)
      window.removeEventListener('blur', releasePointers)
      window.removeEventListener('wheel', onWheel)
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current)
        toastTimer.current = null
      }
    }
  }, [showToast])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target
      if (target instanceof Node) {
        if (menuRef.current?.contains(target) === true) return
        if (moreRef.current?.contains(target) === true) return
      }
      setMenuOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown, true)
    return () => window.removeEventListener('mousedown', onPointerDown, true)
  }, [menuOpen])

  const tabCount = state === null ? 0 : state.tabs.length

  useEffect(() => {
    const el = tabsRef.current
    if (el === null) return
    const update = (): void => {
      const left = el.scrollLeft > 1
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [tabCount])

  const activeKey = state === null ? '' : panelKey(state)

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeKey])

  if (state === null) return null

  const startDrag = (event: ReactMouseEvent<HTMLElement>): void => {
    if (event.button !== 0) return
    const target = event.target
    if (target instanceof Element && target.closest('button') !== null) return
    dragging.current = true
    window.petPanel.startDrag()
  }
  const startResize = (event: ReactMouseEvent<HTMLElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    resizing.current = true
    window.petPanel.startResize()
  }
  const closeAll = (): void => {
    setMenuOpen(false)
    window.petPanel.closePanel()
  }
  const closeOtherTabs = (): void => {
    const current = stateRef.current
    if (current === null) return
    setMenuOpen(false)
    for (const tab of current.tabs) {
      if (tab.pluginId === current.pluginId && tab.panelId === current.panelId) continue
      window.petPanel.closeTab(tab.pluginId, tab.panelId)
    }
  }
  const selectTab = (tab: PanelTab): void => {
    window.petPanel.selectTab(tab.pluginId, tab.panelId)
  }
  const closeTab = (tab: PanelTab): void => {
    window.petPanel.closeTab(tab.pluginId, tab.panelId)
  }
  const tabClasses = ['panel-tabs']
  if (fade.left) tabClasses.push('panel-tabs--fade-left')
  if (fade.right) tabClasses.push('panel-tabs--fade-right')
  const activeIndex = state.tabs.findIndex(
    (tab) => tab.pluginId === state.pluginId && tab.panelId === state.panelId,
  )

  return (
    <div className="panel-root">
      <div className="panel-card">
        <header className="panel-header" onMouseDown={startDrag}>
          <div ref={tabsRef} className={tabClasses.join(' ')} role="tablist">
            {state.tabs.map((tab) => {
              const active = tab.pluginId === state.pluginId && tab.panelId === state.panelId
              return (
                <div
                  key={panelKey(tab)}
                  className={active ? 'panel-tab panel-tab--active' : 'panel-tab'}
                >
                  <span
                    ref={active ? activeTabRef : undefined}
                    role="tab"
                    tabIndex={0}
                    aria-selected={active}
                    className="panel-tab__label"
                    title={tab.title}
                    onClick={() => selectTab(tab)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        selectTab(tab)
                      }
                    }}
                  >
                    {tab.title}
                  </span>
                  {state.tabs.length > 1 && (
                    <button
                      type="button"
                      className="panel-tab__close"
                      aria-label={`关闭标签页 ${tab.title}`}
                      onClick={() => closeTab(tab)}
                    >
                      ×
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {state.tabs.length > 1 && (
            <button
              ref={moreRef}
              type="button"
              className="panel-more"
              aria-label="标签页操作"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              title="标签页操作"
              onClick={() => setMenuOpen((open) => !open)}
            >
              ⋯
            </button>
          )}
          <button type="button" className="panel-close" aria-label="关闭面板" onClick={closeAll}>
            ×
          </button>
          {menuOpen && state.tabs.length > 1 && (
            <div
              ref={menuRef}
              className="panel-tab-menu"
              role="menu"
              aria-label="标签页操作"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                role="menuitem"
                className="panel-tab-menu__item"
                onClick={closeOtherTabs}
              >
                关闭其他标签
              </button>
              <button
                type="button"
                role="menuitem"
                className="panel-tab-menu__item"
                onClick={closeAll}
              >
                关闭全部
              </button>
            </div>
          )}
        </header>
        <div className="panel-content">
          {state.tabs.map((tab) => (
            <PanelTabPane
              key={panelKey(tab)}
              tab={tab}
              active={tab.pluginId === state.pluginId && tab.panelId === state.panelId}
              reloadSeq={reloadSeq}
              toast={showToast}
              onClose={() => closeTab(tab)}
            />
          ))}
        </div>
        {state.tabs.length > 1 && (
          <footer className="panel-foot">
            <span>
              {state.tabs.length} 个标签 · 当前 {Math.max(activeIndex, 0) + 1}
            </span>
            <span className="panel-foot__spacer" />
            <span className="petui-keyhint panel-foot__hint">
              <kbd className="petui-key">Ctrl</kbd>
              <kbd className="petui-key">Tab</kbd>
              <span className="petui-keyhint__label">切换</span>
            </span>
            <span className="petui-keyhint panel-foot__hint">
              <kbd className="petui-key">Ctrl</kbd>
              <kbd className="petui-key">W</kbd>
              <span className="petui-keyhint__label">关闭</span>
            </span>
          </footer>
        )}
        <div
          className="panel-resize-grip"
          role="separator"
          aria-label="拖动调整面板大小"
          onMouseDown={startResize}
        />
      </div>
      {toastText !== null && <div className="panel-toast">{toastText}</div>}
    </div>
  )
}
