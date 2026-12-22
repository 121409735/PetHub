import { mkdirSync, watch, type FSWatcher } from 'node:fs'
import type { ClipboardEntry, PluginErrorInfo, PluginInfo } from '../../shared/ipc'
import { loadPlugins, type PluginHandlers, type PluginRoot, type PluginServices } from './loader'
import { loadPluginDisabledList, savePluginDisabledList } from './pluginState'
import { PluginRegistry } from './registry'
import type { PluginError } from './types'

const LOG_LIMIT = 200
const WATCH_DEBOUNCE_MS = 250

export interface PluginManagerOptions {
  roots: PluginRoot[]
  buildDir: string
  sdkEntry: string
  uiEntry: string
  resolveFrom?: string
  statePath: string
  handlers: PluginHandlers
  services: Omit<PluginServices, 'plugins'>
  revealPlugin(dir: string): Promise<void>
  log?: (line: string) => void
  onChanged?: (registry: PluginRegistry) => void
}

export interface PluginManager {
  readonly registry: PluginRegistry
  list(): Promise<PluginInfo[]>
  setEnabled(id: string, enabled: boolean): Promise<void>
  reveal(id: string): Promise<void>
  errors(): Promise<PluginErrorInfo[]>
  logs(): Promise<string[]>
  reload(): Promise<void>
  recordError(error: PluginError): void
  emitPanelEvent(pluginId: string, type: 'panelOpen' | 'panelClose', panelId: string): void
  emitClipboardEntry(entry: ClipboardEntry): void
  emitPanelMessage(pluginId: string, action: string, payload: unknown): void
  startWatching(): void
  dispose(): Promise<void>
}

export function createPluginManager(options: PluginManagerOptions): PluginManager {
  const logLines: string[] = []
  const errorTimes = new Map<PluginError, number>()
  let disabledIds = loadPluginDisabledList(options.statePath)
  let registry = new PluginRegistry()
  let reloadChain: Promise<void> = Promise.resolve()
  let watchers: FSWatcher[] = []
  let debounceTimer: NodeJS.Timeout | null = null
  let disposed = false

  const log = (line: string): void => {
    logLines.push(line)
    if (logLines.length > LOG_LIMIT) logLines.shift()
    options.log?.(line)
  }

  const services: PluginServices = {
    ...options.services,
    plugins: {
      list: () => manager.list(),
      setEnabled: (id, enabled) => manager.setEnabled(id, enabled),
      reveal: (id) => manager.reveal(id),
      errors: () => manager.errors(),
      logs: () => manager.logs(),
    },
  }

  async function reloadInternal(): Promise<void> {
    if (disposed) return
    await registry.dispose()
    const next = await loadPlugins({
      roots: options.roots,
      buildDir: options.buildDir,
      sdkEntry: options.sdkEntry,
      uiEntry: options.uiEntry,
      ...(options.resolveFrom !== undefined ? { resolveFrom: options.resolveFrom } : {}),
      disabled: disabledIds,
      log,
      onError: (error) => {
        errorTimes.set(error, Date.now())
      },
      handlers: options.handlers,
      services,
    })
    registry = next
    options.onChanged?.(registry)
  }

  function scheduleReload(): void {
    if (debounceTimer !== null) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      void manager.reload()
    }, WATCH_DEBOUNCE_MS)
  }

  const manager: PluginManager = {
    get registry() {
      return registry
    },
    async list() {
      return registry.infos()
    },
    async setEnabled(id, enabled) {
      const record = registry.getPlugin(id)
      if (record === undefined) throw new Error(`未知插件：${id}`)
      if (!enabled && record.protected) throw new Error(`插件「${id}」不可禁用`)
      const disabled = disabledIds.includes(id)
      if (enabled && !disabled) return
      if (!enabled && disabled) return
      disabledIds = enabled ? disabledIds.filter((item) => item !== id) : [...disabledIds, id]
      savePluginDisabledList(options.statePath, disabledIds)
      log(`[plugins] ${id} 已${enabled ? '启用' : '禁用'}，重新加载插件`)
      await manager.reload()
    },
    async reveal(id) {
      const dir = registry.pluginDir(id)
      if (dir === undefined) throw new Error(`未知插件：${id}`)
      await options.revealPlugin(dir)
    },
    async errors() {
      return registry.errors
        .map((error) => ({ ...error, at: errorTimes.get(error) ?? 0 }))
        .sort((a, b) => b.at - a.at)
    },
    async logs() {
      return [...logLines]
    },
    async reload() {
      reloadChain = reloadChain.then(reloadInternal, reloadInternal)
      return reloadChain
    },
    recordError(error) {
      errorTimes.set(error, Date.now())
      registry.recordError(error)
    },
    emitPanelEvent(pluginId, type, panelId) {
      registry.emitEvent(pluginId, { type, pluginId, panelId })
    },
    emitClipboardEntry(entry) {
      registry.emitClipboardEntry(entry)
    },
    emitPanelMessage(pluginId, action, payload) {
      registry.emitPanelMessage(pluginId, action, payload)
    },
    startWatching() {
      const roots = options.roots
      for (const root of roots) {
        try {
          mkdirSync(root.dir, { recursive: true })
          const watcher = watch(root.dir, { recursive: true }, (_eventType, filename) => {
            if (filename === null) return
            if (filename.includes('node_modules')) return
            if (!/\.(tsx?|jsx?|mjs|cjs|json|css|html)$/i.test(filename)) return
            scheduleReload()
          })
          watcher.on('error', () => {
            // 目录被外部删除时忽略，下次启动重新建立
          })
          watchers.push(watcher)
        } catch {
          // 监听失败的根目录不影响其余插件
        }
      }
    },
    async dispose() {
      disposed = true
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer)
        debounceTimer = null
      }
      for (const watcher of watchers) {
        watcher.close()
      }
      watchers = []
      await registry.dispose()
    },
  }

  return manager
}
