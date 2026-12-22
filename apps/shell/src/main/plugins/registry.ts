import type { AvatarAction, CommandInfo, EmoteOptions } from '@pet/plugin-sdk'
import type {
  AvatarInfo,
  ClipboardEntry,
  MenuCommand,
  PetEventPayload,
  PluginInfo,
} from '../../shared/ipc'
import { withTimeout } from './timeout'
import type { PluginError } from './types'

const DISPOSE_TIMEOUT_MS = 5000

export interface AvatarRendererDescriptor {
  pluginId: string
  hasBundle: boolean
}

export interface PluginHandlers {
  openPanel(pluginId: string, request: NormalizedPanelRequest): void
  toast(pluginId: string, message: string): void
  say(pluginId: string, message: string): void
  emote(pluginId: string, action: AvatarAction | null, options?: EmoteOptions): void
  notify(pluginId: string, title: string, body?: string): void
  reportError(pluginId: string, message: string): void
  log?(pluginId: string, level: 'info' | 'warn' | 'error', message: string): void
}

export interface NormalizedPanelRequest {
  panelId: string
  title?: string
  props: Record<string, unknown>
  width?: number
  height?: number
}

export interface PendingCommand {
  id?: string
  label: string
  icon?: string
  group?: string
  order?: number
  run: () => void | Promise<void>
}

export interface RegisteredCommand {
  id: string
  pluginId: string
  label: string
  icon: string
  group?: string
  run: () => void | Promise<void>
}

export type PluginStatus = 'loaded' | 'disabled' | 'error'

export interface PluginMeta {
  id: string
  name: string
  version: string
  icon: string
  builtin: boolean
  protected: boolean
  dir: string
  permissions?: string[]
  renderer?: string
  avatarBundle?: boolean
}

export interface PluginRecord extends PluginMeta {
  status: PluginStatus
  commandCount: number
  error?: { stage: string; message: string }
}

export interface PluginRuntime {
  dispose?: () => void | Promise<void>
  listeners: Map<string, Set<(payload: PetEventPayload) => void>>
  avatarListeners?: Set<(active: AvatarInfo | null) => void>
  clipboardListeners?: Set<(entry: ClipboardEntry) => void>
  panelMessageListeners?: Set<(action: string, payload: unknown) => unknown | Promise<unknown>>
  cleanups?: Array<() => void>
}

function toInfo(record: PluginRecord): PluginInfo {
  return {
    id: record.id,
    name: record.name,
    version: record.version,
    icon: record.icon,
    builtin: record.builtin,
    protected: record.protected,
    enabled: record.status !== 'disabled',
    status: record.status,
    commandCount: record.commandCount,
    permissions: [...(record.permissions ?? [])],
    ...(record.error !== undefined ? { error: { ...record.error } } : {}),
  }
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

async function disposeRuntime(
  pluginId: string,
  runtime: PluginRuntime,
  onError?: (pluginId: string, message: string) => void,
): Promise<void> {
  for (const set of runtime.listeners.values()) set.clear()
  runtime.avatarListeners?.clear()
  runtime.clipboardListeners?.clear()
  runtime.panelMessageListeners?.clear()
  for (const cleanup of runtime.cleanups ?? []) {
    try {
      cleanup()
    } catch (err) {
      onError?.(pluginId, `资源释放失败：${errMessage(err)}`)
    }
  }
  if (runtime.dispose !== undefined) {
    try {
      await withTimeout(
        Promise.resolve().then(() => runtime.dispose?.()),
        DISPOSE_TIMEOUT_MS,
        `dispose 超时（${DISPOSE_TIMEOUT_MS}ms）`,
      )
    } catch (err) {
      onError?.(pluginId, `dispose 失败：${errMessage(err)}`)
    }
  }
}

export class PluginRegistry {
  private readonly commandList: RegisteredCommand[] = []
  private readonly pluginMap = new Map<string, PluginRecord>()
  private readonly runtimeMap = new Map<string, PluginRuntime>()
  private readonly errorList: PluginError[] = []
  private readonly onError?: (pluginId: string, message: string) => void

  constructor(onError?: (pluginId: string, message: string) => void) {
    this.onError = onError
  }

  get commands(): readonly RegisteredCommand[] {
    return this.commandList
  }

  get errors(): readonly PluginError[] {
    return this.errorList
  }

  hasPlugin(id: string): boolean {
    return this.pluginMap.get(id)?.status === 'loaded'
  }

  getPlugin(id: string): PluginRecord | undefined {
    return this.pluginMap.get(id)
  }

  findByDir(dir: string): PluginRecord | undefined {
    for (const record of this.pluginMap.values()) {
      if (record.dir === dir) return record
    }
    return undefined
  }

  getRuntime(id: string): PluginRuntime | undefined {
    return this.runtimeMap.get(id)
  }

  pluginDir(id: string): string | undefined {
    return this.pluginMap.get(id)?.dir
  }

  hasPermission(id: string, permission: string): boolean {
    return this.pluginMap.get(id)?.permissions?.includes(permission) === true
  }

  avatarRenderers(): Map<string, AvatarRendererDescriptor> {
    const map = new Map<string, AvatarRendererDescriptor>()
    for (const record of this.pluginMap.values()) {
      if (record.status !== 'loaded' || record.renderer === undefined) continue
      map.set(record.renderer, {
        pluginId: record.id,
        hasBundle: record.avatarBundle === true,
      })
    }
    return map
  }

  addPlugin(meta: PluginMeta, pending: PendingCommand[], runtime?: PluginRuntime): void {
    const sorted = [...pending].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    sorted.forEach((cmd, index) => {
      this.commandList.push({
        id: cmd.id !== undefined ? `${meta.id}:${cmd.id}` : `${meta.id}:${index}`,
        pluginId: meta.id,
        label: cmd.label,
        icon: cmd.icon ?? meta.icon,
        ...(cmd.group !== undefined ? { group: cmd.group } : {}),
        run: cmd.run,
      })
    })
    this.pluginMap.set(meta.id, {
      ...meta,
      status: 'loaded',
      commandCount: pending.length,
    })
    this.runtimeMap.set(meta.id, runtime ?? { listeners: new Map() })
  }

  addDisabled(meta: PluginMeta): void {
    this.pluginMap.set(meta.id, { ...meta, status: 'disabled', commandCount: 0 })
  }

  recordError(error: PluginError, meta?: Omit<PluginMeta, 'id'>): void {
    this.errorList.push(error)
    const existing = this.pluginMap.get(error.pluginId)
    if (existing !== undefined && existing.status === 'error') {
      existing.error = { stage: error.stage, message: error.message }
      return
    }
    if (existing !== undefined && existing.status === 'loaded') {
      // 已加载插件运行中出错：保留命令，只展示错误
      return
    }
    this.pluginMap.set(error.pluginId, {
      ...(meta ?? {
        name: error.pluginId,
        version: '',
        icon: '',
        builtin: false,
        protected: false,
        dir: '',
      }),
      id: error.pluginId,
      status: 'error',
      commandCount: 0,
      error: { stage: error.stage, message: error.message },
    })
  }

  removeErrorsFor(pluginId: string): void {
    for (let i = this.errorList.length - 1; i >= 0; i -= 1) {
      if (this.errorList[i].pluginId === pluginId) this.errorList.splice(i, 1)
    }
  }

  /** 卸载单个插件：清掉命令、记录与运行时（含 dispose 钩子）。 */
  async removePlugin(id: string): Promise<void> {
    const runtime = this.runtimeMap.get(id)
    this.runtimeMap.delete(id)
    this.pluginMap.delete(id)
    for (let i = this.commandList.length - 1; i >= 0; i -= 1) {
      if (this.commandList[i].pluginId === id) this.commandList.splice(i, 1)
    }
    if (runtime !== undefined) await disposeRuntime(id, runtime, this.onError)
  }

  /** 把另一份单插件注册表合并进来；id 冲突的插件与命令跳过，返回被跳过的 id。 */
  adopt(other: PluginRegistry): string[] {
    const skipped: string[] = []
    for (const record of other.plugins()) {
      if (this.pluginMap.has(record.id)) {
        skipped.push(record.id)
        continue
      }
      this.pluginMap.set(record.id, {
        ...record,
        ...(record.error !== undefined ? { error: { ...record.error } } : {}),
      })
      const runtime = other.runtimeMap.get(record.id)
      if (runtime !== undefined) this.runtimeMap.set(record.id, runtime)
      for (const cmd of other.commandList) {
        if (cmd.pluginId === record.id) this.commandList.push({ ...cmd })
      }
      for (const err of other.errorList) {
        if (err.pluginId === record.id) this.errorList.push(err)
      }
    }
    return skipped
  }

  plugins(): PluginRecord[] {
    return [...this.pluginMap.values()].map((record) => ({
      ...record,
      ...(record.error !== undefined ? { error: { ...record.error } } : {}),
    }))
  }

  infos(): PluginInfo[] {
    return this.plugins().map(toInfo)
  }

  menuCommands(): MenuCommand[] {
    return this.commandList.map(({ id, pluginId, label, icon, group }) => ({
      id,
      pluginId,
      label,
      icon,
      ...(group !== undefined ? { group } : {}),
    }))
  }

  commandInfos(): CommandInfo[] {
    return this.commandList.map(({ id, pluginId, label, icon, group }) => ({
      id,
      pluginId,
      label,
      icon,
      ...(group !== undefined ? { group } : {}),
    }))
  }

  findCommand(id: string): RegisteredCommand | undefined {
    return this.commandList.find((cmd) => cmd.id === id)
  }

  emitEvent(pluginId: string, payload: PetEventPayload): void {
    const listeners = this.runtimeMap.get(pluginId)?.listeners.get(payload.type)
    if (listeners === undefined) return
    for (const listener of [...listeners]) {
      try {
        listener(payload)
      } catch (err) {
        this.onError?.(pluginId, `事件回调异常（${payload.type}）：${errMessage(err)}`)
      }
    }
  }

  emitAvatarChanged(active: AvatarInfo | null): void {
    for (const [pluginId, runtime] of this.runtimeMap) {
      if (runtime.avatarListeners === undefined) continue
      for (const listener of [...runtime.avatarListeners]) {
        try {
          listener(active)
        } catch (err) {
          this.onError?.(pluginId, `形象变更回调异常：${errMessage(err)}`)
        }
      }
    }
  }

  async emitPanelMessage(pluginId: string, action: string, payload: unknown): Promise<unknown> {
    const handlers = this.runtimeMap.get(pluginId)?.panelMessageListeners
    if (handlers === undefined) return undefined
    let result: unknown
    for (const handler of [...handlers]) {
      try {
        const value = await handler(action, payload)
        if (value !== undefined) result = value
      } catch (err) {
        this.onError?.(pluginId, `面板消息「${action}」处理失败：${errMessage(err)}`)
        throw err
      }
    }
    return result
  }

  emitClipboardEntry(entry: ClipboardEntry): void {
    for (const [pluginId, runtime] of this.runtimeMap) {
      if (runtime.clipboardListeners === undefined) continue
      for (const listener of [...runtime.clipboardListeners]) {
        try {
          listener({ ...entry })
        } catch (err) {
          this.onError?.(pluginId, `剪贴板回调异常：${errMessage(err)}`)
        }
      }
    }
  }

  async dispose(): Promise<void> {
    const runtimes = [...this.runtimeMap.entries()]
    this.runtimeMap.clear()
    this.commandList.length = 0
    this.pluginMap.clear()
    for (const [pluginId, runtime] of runtimes) {
      await disposeRuntime(pluginId, runtime, this.onError)
    }
  }
}
