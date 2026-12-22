import {
  Component,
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

export function PanelApp() {
  const [state, setState] = useState<PanelState | null>(null)
  const [loaded, setLoaded] = useState<LoadedPanel>({ key: '', Component: null, error: null })
  const [toastText, setToastText] = useState<string | null>(null)
  const [reloadSeq, setReloadSeq] = useState(0)
  const toastTimer = useRef<number | null>(null)
  const dragging = useRef(false)
  const resizing = useRef(false)
  const lastWheelAt = useRef(0)

  const showToast = (message: string): void => {
    setToastText(message)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null
      setToastText(null)
    }, TOAST_DURATION_MS)
  }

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
      if (event.key === 'Escape') panel.closePanel()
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
  }, [])

  const pluginId = state?.pluginId ?? ''
  const panelId = state?.panelId ?? ''

  useEffect(() => {
    if (pluginId === '' || panelId === '') return
    const key = `${pluginId}:${panelId}:${reloadSeq}`
    let cancelled = false
    setLoaded({ key, Component: null, error: null })

    const boot = globalThis as PluginBundleGlobal
    boot.__petPluginBundle = undefined
    const script = document.createElement('script')
    script.src = `pethub-plugin://panel/${encodeURIComponent(pluginId)}/panel.js?rev=${reloadSeq}`
    script.async = true
    script.onload = () => {
      if (cancelled) return
      const Component = extractPanelComponent(boot.__petPluginBundle, panelId)
      if (Component !== null) {
        setLoaded({ key, Component, error: null })
      } else {
        setLoaded({ key, Component: null, error: `插件 ${pluginId} 未提供面板「${panelId}」` })
      }
    }
    script.onerror = () => {
      if (cancelled) return
      setLoaded({ key, Component: null, error: `无法加载插件 ${pluginId} 的面板脚本` })
    }
    document.body.appendChild(script)

    return () => {
      cancelled = true
      script.onload = null
      script.onerror = null
      script.remove()
    }
  }, [pluginId, panelId, reloadSeq])

  if (state === null) return null

  const close = (): void => window.petPanel.closePanel()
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
  const key = `${state.pluginId}:${state.panelId}:${reloadSeq}`
  const ready = loaded.key === key
  const Active = ready ? loaded.Component : null
  const error = ready ? loaded.error : null

  return (
    <div className="panel-root">
      <div className="panel-card">
        <header className="panel-header" onMouseDown={startDrag}>
          <span className="panel-title">{state.title}</span>
          <button type="button" className="panel-close" aria-label="关闭面板" onClick={close}>
            ×
          </button>
        </header>
        <div className="panel-content">
          {error !== null ? (
            <div className="panel-error">{error}</div>
          ) : Active !== null ? (
            <PanelErrorBoundary key={key}>
              <Active
                props={state.props}
                close={close}
                toast={showToast}
                say={(message) => {
                  void window.petPanel.say(message)
                }}
                send={(action, payload) => window.petPanel.sendToPlugin(action, payload)}
                clipboard={{
                  writeText: (text) => window.petPanel.writeClipboard(text),
                  readText: () => window.petPanel.readClipboard(),
                  history: () => window.petPanel.clipboardHistory(),
                  remove: (id) => window.petPanel.removeClipboardEntry(id),
                  clear: () => window.petPanel.clearClipboardHistory(),
                  onChange: (listener) => window.petPanel.onClipboardChange(listener),
                }}
                storage={window.petPanel.storage}
                http={{ request: (request) => window.petPanel.httpRequest(request) }}
                plugins={window.petPanel.plugins}
                avatar={window.petPanel.avatar}
                commands={window.petPanel.commands}
              />
            </PanelErrorBoundary>
          ) : (
            <div className="panel-loading">加载中…</div>
          )}
        </div>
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
