import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  watch,
  type FSWatcher,
} from 'node:fs'
import { basename, isAbsolute, join, relative } from 'node:path'
import type {
  CommandInfo,
  PluginScaffoldInput,
  PluginScaffoldResult,
  PluginTemplateInfo,
} from '@pet/plugin-sdk'
import type { ClipboardEntry, PluginErrorInfo, PluginInfo } from '../../shared/ipc'
import { createPluginBus } from './bus'
import { loadPlugins, type PluginHandlers, type PluginRoot, type PluginServices } from './loader'
import { loadPluginDisabledList, savePluginDisabledList } from './pluginState'
import { PluginRegistry } from './registry'
import { installPluginFromDirectory, listPluginTemplates, scaffoldPlugin } from './scaffold'
import type { PluginError } from './types'

const LOG_LIMIT = 200
const WATCH_DEBOUNCE_MS = 250
const LOG_FILE_LIMIT_BYTES = 1024 * 1024

export interface PluginScaffoldHost {
  templatesRoot: string
  userPluginsDir: string
  /** 打开系统目录选择框；取消返回 null */
  pickFolder(): Promise<string | null>
}

export interface PluginManagerOptions {
  roots: PluginRoot[]
  buildDir: string
  sdkEntry: string
  uiEntry: string
  resolveFrom?: string
  statePath: string
  logFile?: string
  handlers: PluginHandlers
  services: Omit<PluginServices, 'plugins' | 'commands'>
  revealPlugin(dir: string): Promise<void>
  /** 未提供时 scaffold / installFromFolder 会抛错 */
  scaffold?: PluginScaffoldHost
  log?: (line: string) => void
  /** changedPluginIds 为 undefined 表示全量重载；否则只列本次变动的插件 id */
  onChanged?: (registry: PluginRegistry, changedPluginIds?: readonly string[]) => void
}

export interface PluginManager {
  readonly registry: PluginRegistry
  list(): Promise<PluginInfo[]>
  setEnabled(id: string, enabled: boolean): Promise<void>
  reveal(id: string): Promise<void>
  errors(): Promise<PluginErrorInfo[]>
  logs(): Promise<string[]>
  reload(): Promise<void>
  /** 立即重载指定插件目录（新建/安装后调用，不等 fs.watch 去抖） */
  refreshPluginDir(dir: string, builtin: boolean): Promise<void>
  templates(): PluginTemplateInfo[]
  /** 按模板在用户插件目录新建插件并热加载 */
  scaffold(input: PluginScaffoldInput): Promise<PluginScaffoldResult>
  /** 选择本地文件夹安装为用户插件；取消返回 null */
  installFromFolder(): Promise<PluginScaffoldResult | null>
  commandsList(): CommandInfo[]
  runCommand(id: string): Promise<void>
  recordError(error: PluginError): void
  recordLog(line: string): void
  emitPanelEvent(pluginId: string, type: 'panelOpen' | 'panelClose', panelId: string): void
  emitClipboardEntry(entry: ClipboardEntry): void
  emitPanelMessage(pluginId: string, action: string, payload: unknown): Promise<unknown>
  startWatching(): void
  dispose(): Promise<void>
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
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
  const pendingDirs = new Map<string, { root: PluginRoot; dirName: string }>()

  const appendLogFile = (line: string): void => {
    if (options.logFile === undefined) return
    try {
      mkdirSync(join(options.logFile, '..'), { recursive: true })
      if (existsSync(options.logFile) && statSync(options.logFile).size > LOG_FILE_LIMIT_BYTES) {
        const rotated = `${options.logFile}.1`
        rmSync(rotated, { force: true })
        renameSync(options.logFile, rotated)
      }
      appendFileSync(options.logFile, `[${new Date().toISOString()}] ${line}\n`, 'utf8')
    } catch {
      // 日志落盘失败不影响主流程
    }
  }

  const log = (line: string): void => {
    logLines.push(line)
    if (logLines.length > LOG_LIMIT) logLines.shift()
    options.log?.(line)
    appendLogFile(line)
  }

  if (options.logFile !== undefined) {
    try {
      const tail = readFileSync(options.logFile, 'utf8')
        .split(/\r?\n/)
        .filter((line) => line.trim() !== '')
        .slice(-LOG_LIMIT)
      logLines.push(...tail)
    } catch {
      // 首次运行没有日志文件
    }
  }

  const bus = createPluginBus({
    onError: (pluginId, message) => {
      log(`[bus] ${pluginId}：${message}`)
      options.handlers.reportError(pluginId, message)
    },
  })

  const services: PluginServices = {
    ...options.services,
    plugins: {
      list: () => manager.list(),
      setEnabled: (id, enabled) => manager.setEnabled(id, enabled),
      reveal: (id) => manager.reveal(id),
      errors: () => manager.errors(),
      logs: () => manager.logs(),
      templates: () => Promise.resolve(manager.templates()),
      scaffold: (input) => manager.scaffold(input),
      installFromFolder: () => manager.installFromFolder(),
    },
    commands: {
      list: async () => manager.commandsList(),
      run: (id) => manager.runCommand(id),
    },
  }

  async function loadIntoRegistry(
    roots: PluginRoot[],
    only: readonly string[] | undefined,
  ): Promise<PluginRegistry> {
    const collected: PluginError[] = []
    const next = await loadPlugins({
      roots,
      ...(only !== undefined ? { only } : {}),
      buildDir: options.buildDir,
      sdkEntry: options.sdkEntry,
      uiEntry: options.uiEntry,
      ...(options.resolveFrom !== undefined ? { resolveFrom: options.resolveFrom } : {}),
      disabled: disabledIds,
      bus,
      log,
      onError: (error) => {
        errorTimes.set(error, Date.now())
      },
      onListenerError: (pluginId, message) => {
        collected.push({ pluginId, stage: 'runtime', message })
      },
      handlers: options.handlers,
      services,
    })
    for (const error of collected) {
      next.recordError(error)
      errorTimes.set(error, Date.now())
    }
    return next
  }

  async function reloadInternal(): Promise<void> {
    if (disposed) return
    bus.clear()
    await registry.dispose()
    registry = await loadIntoRegistry(options.roots, undefined)
    options.onChanged?.(registry)
  }

  function clearErrorTimes(pluginId: string): void {
    for (const error of [...errorTimes.keys()]) {
      if (error.pluginId === pluginId) errorTimes.delete(error)
    }
  }

  async function reloadDir(root: PluginRoot, dirName: string): Promise<void> {
    if (disposed) return
    const fullDir = join(root.dir, dirName)
    const changed: string[] = []
    const old = registry.findByDir(fullDir)
    if (old !== undefined) {
      changed.push(old.id)
      await registry.removePlugin(old.id)
      registry.removeErrorsFor(old.id)
      bus.disposePlugin(old.id)
      clearErrorTimes(old.id)
    }
    if (!existsSync(fullDir)) {
      if (changed.length > 0) {
        log(`[plugins] ${dirName} 已移除`)
        options.onChanged?.(registry, changed)
      }
      return
    }

    const next = await loadIntoRegistry([{ dir: root.dir, builtin: root.builtin }], [dirName])
    const skipped = registry.adopt(next)
    for (const id of skipped) {
      await next.removePlugin(id)
      const message = '插件 id 重复，已跳过重载的插件'
      const error: PluginError = { pluginId: id, stage: 'manifest', message }
      registry.recordError(error)
      errorTimes.set(error, Date.now())
      log(`[plugins] ${id} ${message}`)
    }
    const loadedIds = next.plugins().map((record) => record.id)
    for (const id of loadedIds) if (!changed.includes(id)) changed.push(id)
    if (changed.length > 0) options.onChanged?.(registry, changed)
  }

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = reloadChain.then(task, task)
    reloadChain = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  function rootForDir(dir: string, builtin: boolean): PluginRoot | undefined {
    return options.roots.find((root) => root.builtin === builtin && isInside(root.dir, dir))
  }

  function scheduleReload(): void {
    if (debounceTimer !== null) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      const entries = [...pendingDirs.values()]
      pendingDirs.clear()
      if (entries.length === 0) return
      void enqueue(async () => {
        for (const entry of entries) await reloadDir(entry.root, entry.dirName)
      })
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
      const root = record.dir === '' ? undefined : rootForDir(record.dir, record.builtin)
      if (root === undefined) {
        await manager.reload()
        return
      }
      await enqueue(() => reloadDir(root, basename(record.dir)))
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
      return enqueue(() => reloadInternal())
    },
    async refreshPluginDir(dir, builtin) {
      const root = rootForDir(dir, builtin)
      if (root === undefined) {
        await manager.reload()
        return
      }
      await enqueue(() => reloadDir(root, basename(dir)))
    },
    templates() {
      return listPluginTemplates()
    },
    async scaffold(input) {
      const host = options.scaffold
      if (host === undefined) throw new Error('宿主未提供插件模板目录')
      const result = scaffoldPlugin({
        templatesRoot: host.templatesRoot,
        userPluginsDir: host.userPluginsDir,
        input,
        reservedIds: registry.plugins().map((plugin) => plugin.id),
      })
      log(`[plugins] 已创建插件 ${result.id}：${result.dir}`)
      await manager.refreshPluginDir(result.dir, false)
      return result
    },
    async installFromFolder() {
      const host = options.scaffold
      if (host === undefined) throw new Error('宿主未提供插件安装目录')
      const sourceDir = await host.pickFolder()
      if (sourceDir === null) return null
      const result = installPluginFromDirectory({
        sourceDir,
        userPluginsDir: host.userPluginsDir,
        reservedIds: registry.plugins().map((plugin) => plugin.id),
      })
      log(`[plugins] 已从 ${sourceDir} 安装插件 ${result.id}：${result.dir}`)
      await manager.refreshPluginDir(result.dir, false)
      return result
    },
    commandsList() {
      return registry.commandInfos()
    },
    async runCommand(id) {
      const command = registry.findCommand(id)
      if (command === undefined) throw new Error(`命令不存在：${id}`)
      try {
        await command.run()
      } catch (err) {
        const message = `命令「${command.label}」执行失败：${errMessage(err)}`
        manager.recordError({ pluginId: command.pluginId, stage: 'runtime', message })
        log(`[plugins] ${command.pluginId} ${message}`)
        throw new Error(message, { cause: err })
      }
    },
    recordError(error) {
      errorTimes.set(error, Date.now())
      registry.recordError(error)
    },
    recordLog(line) {
      log(line)
    },
    emitPanelEvent(pluginId, type, panelId) {
      registry.emitEvent(pluginId, { type, pluginId, panelId })
    },
    emitClipboardEntry(entry) {
      registry.emitClipboardEntry(entry)
    },
    emitPanelMessage(pluginId, action, payload) {
      return registry.emitPanelMessage(pluginId, action, payload)
    },
    startWatching() {
      for (const root of options.roots) {
        try {
          mkdirSync(root.dir, { recursive: true })
          const watcher = watch(root.dir, { recursive: true }, (_eventType, filename) => {
            if (filename === null) return
            if (filename.includes('node_modules')) return
            if (!/\.(tsx?|jsx?|mjs|cjs|json|css|html)$/i.test(filename)) return
            const parts = filename.split(/[\\/]/)
            const dirName = parts[0]
            if (parts.length < 2 || dirName === '' || dirName === '.') {
              pendingDirs.clear()
              void manager.reload()
              return
            }
            pendingDirs.set(join(root.dir, dirName), { root, dirName })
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
      bus.clear()
      await registry.dispose()
    },
  }

  return manager
}
