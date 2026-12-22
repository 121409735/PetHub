import { mkdir, readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type {
  AvatarInfo,
  ClipboardApi,
  ClipboardEntry,
  CommandsApi,
  HttpRequestOptions,
  HttpResponse,
  LogLevel,
  PanelMessageHandler,
  PetApi,
  PetEvent,
  PetEventPayload,
  PluginDefinition,
  PluginsApi,
} from '@pet/plugin-sdk'
import { SDK_VERSION } from '@pet/plugin-sdk'
import { AVATAR_ACTIONS, type AvatarAction } from '../../shared/avatar'
import type { PluginBus } from './bus'
import { compilePlugin } from './compile'
import { isSdkCompatible, parseManifest } from './manifest'
import {
  PluginRegistry,
  type PendingCommand,
  type PluginHandlers,
  type PluginMeta,
  type PluginRuntime,
  type NormalizedPanelRequest,
} from './registry'
import type { PluginError } from './types'
import { withTimeout } from './timeout'

const SETUP_TIMEOUT_MS = 5000
const SAY_MAX_LENGTH = 120
const COMMAND_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

export type { NormalizedPanelRequest, PluginHandlers } from './registry'

export interface PluginServices {
  http: {
    request(
      pluginId: string,
      permissions: readonly string[],
      request: string | HttpRequestOptions,
    ): Promise<HttpResponse>
  }
  storage: {
    get(pluginId: string, key: string): Promise<unknown>
    set(pluginId: string, key: string, value: unknown): Promise<void>
    remove(pluginId: string, key: string): Promise<void>
  }
  clipboard: Omit<ClipboardApi, 'onChange'>
  hotkey: {
    register(pluginId: string, accelerator: string, handler: () => void): () => void
  }
  plugins: PluginsApi
  commands?: CommandsApi
  avatar: {
    list(): Promise<AvatarInfo[]>
    active(): Promise<AvatarInfo | null>
    activate(by: string, id: string): Promise<void>
  }
}

export interface PluginRoot {
  dir: string
  builtin: boolean
}

export interface LoadOptions {
  roots: Array<string | PluginRoot>
  buildDir: string
  sdkEntry: string
  uiEntry: string
  resolveFrom?: string
  disabled?: readonly string[]
  /** 只加载这些目录名（按插件目录名），用于单插件增量重载 */
  only?: readonly string[]
  setupTimeoutMs?: number
  bus?: PluginBus
  log?: (line: string) => void
  onError?: (error: PluginError) => void
  onListenerError?: (pluginId: string, message: string) => void
  handlers?: PluginHandlers
  services?: PluginServices
}

function unavailableServices(): PluginServices {
  const unavailable = (name: string) => (): Promise<never> =>
    Promise.reject(new Error(`宿主未提供 ${name} 服务`))
  return {
    http: { request: unavailable('http') },
    storage: {
      get: unavailable('storage'),
      set: unavailable('storage'),
      remove: unavailable('storage'),
    },
    clipboard: {
      writeText: unavailable('clipboard'),
      readText: unavailable('clipboard'),
      history: unavailable('clipboard'),
      remove: unavailable('clipboard'),
      clear: unavailable('clipboard'),
    },
    hotkey: {
      register: () => {
        throw new Error('宿主未提供 hotkey 服务')
      },
    },
    plugins: {
      list: unavailable('plugins'),
      setEnabled: unavailable('plugins'),
      reveal: unavailable('plugins'),
      errors: unavailable('plugins'),
      logs: unavailable('plugins'),
      templates: unavailable('plugins'),
      scaffold: unavailable('plugins'),
      installFromFolder: unavailable('plugins'),
    },
    commands: {
      list: unavailable('commands'),
      run: unavailable('commands'),
    },
    avatar: {
      list: () => Promise.resolve([]),
      active: () => Promise.resolve(null),
      activate: unavailable('avatar'),
    },
  }
}

function unavailableBus(): PluginBus {
  const unavailable = (): never => {
    throw new Error('宿主未提供 bus 服务')
  }
  return {
    provide: unavailable,
    invoke: () => Promise.reject(new Error('宿主未提供 bus 服务')),
    emit: unavailable,
    on: unavailable,
    disposePlugin: () => {},
    clear: () => {},
    has: () => false,
    providers: () => [],
  }
}

function errStack(err: unknown): string | undefined {
  return err instanceof Error && typeof err.stack === 'string' ? err.stack : undefined
}

function clampSay(message: string): string {
  return message.length > SAY_MAX_LENGTH ? `${message.slice(0, SAY_MAX_LENGTH - 1)}…` : message
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function formatPluginError(error: PluginError): string {
  const parts = [`[plugins] ${error.pluginId} 加载失败（${error.stage}）`]
  if (error.missingFields && error.missingFields.length > 0) {
    parts.push(`缺失字段: ${error.missingFields.join(', ')}`)
  }
  if (error.file) parts.push(`文件: ${error.file}`)
  parts.push(error.message)
  return parts.join(' | ')
}

async function listPluginDirs(root: string): Promise<string[]> {
  try {
    await mkdir(root, { recursive: true })
    const entries = await readdir(root, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

function normalizePanelRequest(pluginId: string, request: unknown): NormalizedPanelRequest {
  if (
    request !== undefined &&
    (request === null || typeof request !== 'object' || Array.isArray(request))
  ) {
    throw new Error(`pet.ui.panel("${pluginId}") 参数必须是对象`)
  }
  const raw = (request ?? {}) as Record<string, unknown>
  const id = raw.id === undefined ? 'main' : raw.id
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
    throw new Error('pet.ui.panel 的 id 只能使用小写字母、数字、下划线和连字符')
  }
  if (raw.title !== undefined && typeof raw.title !== 'string') {
    throw new Error('pet.ui.panel 的 title 必须是字符串')
  }
  if (
    raw.props !== undefined &&
    (raw.props === null || typeof raw.props !== 'object' || Array.isArray(raw.props))
  ) {
    throw new Error('pet.ui.panel 的 props 必须是对象')
  }
  let props: Record<string, unknown> = {}
  if (raw.props !== undefined) {
    try {
      props = JSON.parse(JSON.stringify(raw.props)) as Record<string, unknown>
    } catch {
      throw new Error('pet.ui.panel 的 props 必须可序列化')
    }
  }
  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  const width = normalizePanelDimension(raw.width, 'width')
  const height = normalizePanelDimension(raw.height, 'height')
  return {
    panelId: id,
    ...(title !== '' ? { title } : {}),
    props,
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
  }
}

function normalizePanelDimension(value: unknown, field: 'width' | 'height'): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`pet.ui.panel 的 ${field} 必须是正数`)
  }
  return Math.round(value)
}

function requireMessage(message: unknown, api: string): string {
  if (typeof message !== 'string' || message.trim() === '') {
    throw new Error(`${api} 需要非空消息`)
  }
  return message.trim()
}

interface PluginContext {
  pluginId: string
  pending: PendingCommand[]
  commandIds: Set<string>
  handlers: PluginHandlers
  services: PluginServices
  bus: PluginBus
  listeners: Map<string, Set<(payload: PetEventPayload) => void>>
  avatarListeners: Set<(active: AvatarInfo | null) => void>
  clipboardListeners: Set<(entry: ClipboardEntry) => void>
  panelMessageListeners: Set<PanelMessageHandler>
  cleanups: Array<() => void>
  aborted: boolean
}

function createPetApi(context: PluginContext, permissions: readonly string[]): PetApi {
  const {
    pluginId,
    pending,
    commandIds,
    handlers,
    services,
    bus,
    listeners,
    avatarListeners,
    clipboardListeners,
    panelMessageListeners,
    cleanups,
  } = context

  const assertActive = (): void => {
    if (context.aborted) throw new Error('插件已卸载，无法继续调用宿主 API')
  }

  const requireManagement = (): PluginsApi => {
    if (!permissions.includes('management')) {
      throw new Error(`插件「${pluginId}」未声明 "management" 权限，无法管理插件`)
    }
    return services.plugins
  }

  const requireCommands = (): CommandsApi => {
    if (services.commands === undefined) throw new Error('宿主未提供 commands 服务')
    return services.commands
  }

  return {
    command(label, options) {
      assertActive()
      if (typeof label !== 'string' || label.trim() === '') {
        throw new Error('pet.command 需要非空 label')
      }
      if (!options || typeof options.run !== 'function') {
        throw new Error(`pet.command("${label}") 缺少 run 函数`)
      }
      const icon =
        typeof options.icon === 'string' && options.icon !== '' ? options.icon : undefined
      let id: string | undefined
      if (options.id !== undefined) {
        if (typeof options.id !== 'string' || !COMMAND_ID_PATTERN.test(options.id)) {
          throw new Error('pet.command 的 id 只能使用小写字母、数字和连字符')
        }
        if (commandIds.has(options.id)) {
          throw new Error(`pet.command 的 id「${options.id}」重复`)
        }
        commandIds.add(options.id)
        id = options.id
      }
      const group =
        typeof options.group === 'string' && options.group.trim() !== ''
          ? options.group.trim()
          : undefined
      const order =
        typeof options.order === 'number' && Number.isFinite(options.order)
          ? options.order
          : undefined
      pending.push({
        ...(id !== undefined ? { id } : {}),
        label: label.trim(),
        icon,
        ...(group !== undefined ? { group } : {}),
        ...(order !== undefined ? { order } : {}),
        run: options.run,
      })
    },
    commands: {
      list() {
        return requireCommands().list()
      },
      run(id) {
        return requireCommands().run(id)
      },
    },
    ui: {
      panel(request) {
        assertActive()
        handlers.openPanel(pluginId, normalizePanelRequest(pluginId, request))
      },
      toast(message) {
        assertActive()
        handlers.toast(pluginId, requireMessage(message, 'pet.ui.toast'))
      },
    },
    say(message) {
      assertActive()
      handlers.say(pluginId, clampSay(requireMessage(message, 'pet.say')))
    },
    log(level, message) {
      const allowed: readonly string[] = ['info', 'warn', 'error']
      if (!allowed.includes(level)) throw new Error('pet.log 的 level 只能是 info/warn/error')
      const text = requireMessage(message, 'pet.log')
      if (handlers.log !== undefined) handlers.log(pluginId, level as LogLevel, text)
      else console.log(`[plugin:${pluginId}] [${level}] ${text}`)
    },
    emote(action, options) {
      assertActive()
      if (action !== null) {
        if (typeof action !== 'string' || !(AVATAR_ACTIONS as readonly string[]).includes(action)) {
          throw new Error(`pet.emote 不支持的姿态「${String(action)}」`)
        }
      }
      let persist = false
      if (options !== undefined) {
        if (typeof options !== 'object' || options === null || Array.isArray(options)) {
          throw new Error('pet.emote 的 options 必须是对象')
        }
        if (options.persist !== undefined && typeof options.persist !== 'boolean') {
          throw new Error('pet.emote 的 persist 必须是布尔值')
        }
        persist = options.persist === true
      }
      handlers.emote(
        pluginId,
        action as AvatarAction | null,
        persist ? { persist: true } : undefined,
      )
    },
    notify(title, body) {
      assertActive()
      const cleanTitle = requireMessage(title, 'pet.notify')
      if (body !== undefined && typeof body !== 'string') {
        throw new Error('pet.notify 的 body 必须是字符串')
      }
      const cleanBody = body === undefined ? undefined : body.trim()
      handlers.notify(pluginId, cleanTitle, cleanBody === '' ? undefined : cleanBody)
    },
    onPanelMessage(handler) {
      assertActive()
      if (typeof handler !== 'function') {
        throw new Error('pet.onPanelMessage 需要回调函数')
      }
      panelMessageListeners.add(handler)
      return () => {
        panelMessageListeners.delete(handler)
      }
    },
    on(event: PetEvent, handler) {
      assertActive()
      if (event !== 'panelOpen' && event !== 'panelClose') {
        throw new Error(`pet.on 不支持事件「${String(event)}」（支持 panelOpen/panelClose）`)
      }
      if (typeof handler !== 'function') {
        throw new Error('pet.on 需要回调函数')
      }
      let set = listeners.get(event)
      if (set === undefined) {
        set = new Set()
        listeners.set(event, set)
      }
      set.add(handler)
      return () => {
        set?.delete(handler)
      }
    },
    http: {
      request(request) {
        return services.http.request(pluginId, permissions, request)
      },
    },
    storage: {
      get<T = unknown>(key: string): Promise<T | undefined> {
        return services.storage.get(pluginId, key) as Promise<T | undefined>
      },
      set(key, value) {
        return services.storage.set(pluginId, key, value)
      },
      remove(key) {
        return services.storage.remove(pluginId, key)
      },
    },
    clipboard: {
      writeText(text) {
        return services.clipboard.writeText(text)
      },
      readText() {
        return services.clipboard.readText()
      },
      history() {
        return services.clipboard.history()
      },
      remove(id) {
        return services.clipboard.remove(id)
      },
      clear() {
        return services.clipboard.clear()
      },
      onChange(handler) {
        if (typeof handler !== 'function') {
          throw new Error('pet.clipboard.onChange 需要回调函数')
        }
        clipboardListeners.add(handler)
        return () => {
          clipboardListeners.delete(handler)
        }
      },
    },
    hotkey(accelerator, handler) {
      assertActive()
      try {
        const dispose = services.hotkey.register(pluginId, accelerator, handler)
        cleanups.push(dispose)
        return dispose
      } catch (err) {
        const message = errMessage(err)
        handlers.reportError(pluginId, message)
        throw new Error(message, { cause: err })
      }
    },
    plugins: {
      list() {
        return requireManagement().list()
      },
      setEnabled(id, enabled) {
        return requireManagement().setEnabled(id, enabled)
      },
      reveal(id) {
        return requireManagement().reveal(id)
      },
      errors() {
        return requireManagement().errors()
      },
      logs() {
        return requireManagement().logs()
      },
      templates() {
        return requireManagement().templates()
      },
      scaffold(input) {
        return requireManagement().scaffold(input)
      },
      installFromFolder() {
        return requireManagement().installFromFolder()
      },
    },
    bus: {
      provide(name, handler) {
        assertActive()
        const dispose = bus.provide(pluginId, name, handler)
        cleanups.push(dispose)
        return dispose
      },
      invoke(name, payload, options) {
        return bus.invoke(pluginId, name, payload, options)
      },
      emit(topic, payload) {
        assertActive()
        bus.emit(pluginId, topic, payload)
      },
      on(topic, listener) {
        assertActive()
        const dispose = bus.on(pluginId, topic, listener)
        cleanups.push(dispose)
        return dispose
      },
    },
    avatar: {
      list() {
        return services.avatar.list()
      },
      active() {
        return services.avatar.active()
      },
      async activate(id) {
        assertActive()
        if (typeof id !== 'string' || id.trim() === '') {
          throw new Error('pet.avatar.activate 需要形象 id')
        }
        if (!permissions.includes('avatar')) {
          throw new Error(`插件「${pluginId}」未声明 "avatar" 权限，无法切换形象`)
        }
        await services.avatar.activate(pluginId, id.trim())
      },
      onChanged(handler) {
        if (typeof handler !== 'function') {
          throw new Error('pet.avatar.onChanged 需要回调函数')
        }
        avatarListeners.add(handler)
        return () => {
          avatarListeners.delete(handler)
        }
      },
    },
  }
}

function loadDefinition(outfile: string, resolveFrom: string): PluginDefinition {
  const requireFromApp = createRequire(resolveFrom)
  delete requireFromApp.cache[outfile]
  const mod = requireFromApp(outfile) as { default?: unknown }
  const candidate = (mod.default ?? mod) as Partial<PluginDefinition> | null
  if (!candidate || typeof candidate.setup !== 'function') {
    throw new Error('入口未导出 definePlugin 定义的插件（缺少 default.setup）')
  }
  return candidate as PluginDefinition
}

function normalizeRoots(roots: LoadOptions['roots']): PluginRoot[] {
  return roots.map((root) => (typeof root === 'string' ? { dir: root, builtin: false } : root))
}

export async function loadPlugins(options: LoadOptions): Promise<PluginRegistry> {
  const log = options.log ?? ((line: string) => console.log(line))
  const handlers: PluginHandlers = options.handlers ?? {
    openPanel: (pluginId, request) => log(`[plugins] ${pluginId} 请求打开面板 ${request.panelId}`),
    toast: (pluginId, message) => log(`[plugins] ${pluginId} toast: ${message}`),
    say: (pluginId, message) => log(`[plugins] ${pluginId} say: ${message}`),
    emote: (pluginId, action) => log(`[plugins] ${pluginId} emote: ${action ?? 'none'}`),
    notify: (pluginId, title, body) =>
      log(`[plugins] ${pluginId} notify: ${title}${body ? ` - ${body}` : ''}`),
    reportError: (pluginId, message) => log(`[plugins] ${pluginId} 错误：${message}`),
  }
  const services: PluginServices = options.services ?? unavailableServices()
  const bus = options.bus ?? unavailableBus()
  const disabled = new Set(options.disabled ?? [])
  const only = options.only === undefined ? null : new Set(options.only)
  const setupTimeoutMs = options.setupTimeoutMs ?? SETUP_TIMEOUT_MS
  const resolveFrom = options.resolveFrom ?? join(process.cwd(), 'package.json')
  const registry = new PluginRegistry(options.onListenerError)

  const dirs: Array<{ dir: string; dirName: string; builtin: boolean }> = []
  for (const root of normalizeRoots(options.roots)) {
    for (const name of await listPluginDirs(root.dir)) {
      if (only !== null && !only.has(name)) continue
      dirs.push({ dir: join(root.dir, name), dirName: name, builtin: root.builtin })
    }
  }

  const fail = (error: PluginError, meta?: Omit<PluginMeta, 'id'>): void => {
    registry.recordError(error, meta)
    options.onError?.(error)
    log(formatPluginError(error))
  }

  for (const { dir, dirName, builtin } of dirs) {
    const fallbackMeta = (id: string): PluginMeta => ({
      id,
      name: id,
      version: '',
      icon: '',
      builtin,
      protected: false,
      dir,
    })
    const skipDisabled = (id: string): boolean => {
      if (!disabled.has(id)) return false
      registry.addDisabled(fallbackMeta(id))
      log(`[plugins] ${id} 已禁用，跳过加载`)
      return true
    }

    const manifestPath = join(dir, 'plugin.json')
    let raw: string
    try {
      raw = await readFile(manifestPath, 'utf8')
    } catch (err) {
      if (skipDisabled(dirName)) continue
      fail(
        {
          pluginId: dirName,
          stage: 'manifest',
          message: `缺少 plugin.json 或无法读取：${errMessage(err)}`,
          file: manifestPath,
        },
        fallbackMeta(dirName),
      )
      continue
    }

    const parsed = parseManifest(raw, manifestPath, dirName)
    if (!parsed.ok) {
      if (skipDisabled(parsed.error.pluginId)) continue
      fail(parsed.error, fallbackMeta(parsed.error.pluginId))
      continue
    }
    const manifest = parsed.manifest
    if (manifest.sdk !== undefined && !isSdkCompatible(manifest.sdk)) {
      fail(
        {
          pluginId: manifest.id,
          stage: 'manifest',
          message: `插件声明 sdk「${manifest.sdk}」与当前 SDK ${SDK_VERSION} 不兼容（支持 ^${SDK_VERSION.split('.').slice(0, 2).join('.')}）`,
          file: manifestPath,
        },
        fallbackMeta(manifest.id),
      )
      continue
    }
    const meta: PluginMeta = {
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      icon: manifest.icon,
      builtin,
      protected: builtin && manifest.protected === true,
      dir,
      permissions: [...manifest.permissions],
      ...(manifest.renderer !== undefined ? { renderer: manifest.renderer } : {}),
    }

    if (registry.getPlugin(manifest.id) !== undefined) {
      fail({
        pluginId: manifest.id,
        stage: 'manifest',
        message: '插件 id 重复，已跳过后加载的同名插件',
        file: manifestPath,
      })
      continue
    }

    if (disabled.has(manifest.id)) {
      registry.addDisabled(meta)
      log(`[plugins] ${manifest.id} 已禁用，跳过加载`)
      continue
    }

    const compiled = await compilePlugin({
      pluginId: manifest.id,
      pluginDir: dir,
      buildDir: options.buildDir,
      sdkEntry: options.sdkEntry,
      uiEntry: options.uiEntry,
      resolveFrom,
      ...(manifest.avatar !== undefined ? { avatarEntry: manifest.avatar } : {}),
    })
    if (!compiled.ok) {
      fail(compiled.error, meta)
      continue
    }
    meta.avatarBundle = compiled.avatarOutfile !== undefined
    if (compiled.panelWarning) {
      log(`[plugins] ${manifest.id} 面板编译失败（命令仍可用）：${compiled.panelWarning}`)
    }

    let definition: PluginDefinition
    try {
      definition = loadDefinition(compiled.outfile, resolveFrom)
    } catch (err) {
      fail(
        {
          pluginId: manifest.id,
          stage: 'load',
          message: errMessage(err),
          file: compiled.outfile,
          ...(errStack(err) !== undefined ? { stack: errStack(err) } : {}),
        },
        meta,
      )
      continue
    }

    const pending: PendingCommand[] = []
    const commandIds = new Set<string>()
    const listeners = new Map<string, Set<(payload: PetEventPayload) => void>>()
    const avatarListeners = new Set<(active: AvatarInfo | null) => void>()
    const clipboardListeners = new Set<(entry: ClipboardEntry) => void>()
    const panelMessageListeners = new Set<PanelMessageHandler>()
    const cleanups: Array<() => void> = []
    const context: PluginContext = {
      pluginId: manifest.id,
      pending,
      commandIds,
      handlers,
      services,
      bus,
      listeners,
      avatarListeners,
      clipboardListeners,
      panelMessageListeners,
      cleanups,
      aborted: false,
    }
    try {
      const api = createPetApi(context, manifest.permissions)
      await withTimeout(
        Promise.resolve().then(() => definition.setup(api)),
        setupTimeoutMs,
        `setup 超时（${setupTimeoutMs}ms）`,
      )
    } catch (err) {
      context.aborted = true
      for (const cleanup of cleanups) {
        try {
          cleanup()
        } catch {
          // setup 失败时尽力释放已注册的宿主资源
        }
      }
      fail(
        {
          pluginId: manifest.id,
          stage: 'runtime',
          message: `setup 失败：${errMessage(err)}`,
          file: compiled.outfile,
          ...(errStack(err) !== undefined ? { stack: errStack(err) } : {}),
        },
        meta,
      )
      continue
    }

    const runtime: PluginRuntime = {
      listeners,
      avatarListeners,
      clipboardListeners,
      panelMessageListeners,
      cleanups,
      ...(definition.dispose !== undefined ? { dispose: () => definition.dispose?.() } : {}),
    }
    registry.addPlugin(meta, pending, runtime)
    log(`[plugins] 已加载 ${manifest.id}（${pending.length} 条命令）`)
    for (const capability of manifest.consumes ?? []) {
      if (bus.has(capability)) continue
      const message = `缺少依赖能力：${capability}`
      const error: PluginError = { pluginId: manifest.id, stage: 'runtime', message }
      log(`[plugins] ${manifest.id} ${message}`)
      registry.recordError(error)
      options.onError?.(error)
    }
  }

  return registry
}
