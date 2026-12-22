import type { MenuCommand, PetEventPayload, PluginInfo } from '../../shared/ipc'
import type { PluginError } from './types'

export interface PluginHandlers {
  openPanel(pluginId: string, request: NormalizedPanelRequest): void
  toast(pluginId: string, message: string): void
  say(pluginId: string, message: string): void
}

export interface NormalizedPanelRequest {
  panelId: string
  title?: string
  props: Record<string, unknown>
}

export interface PendingCommand {
  label: string
  icon?: string
  run: () => void | Promise<void>
}

export interface RegisteredCommand {
  id: string
  pluginId: string
  label: string
  icon: string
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
}

export interface PluginRecord extends PluginMeta {
  status: PluginStatus
  commandCount: number
  error?: { stage: string; message: string }
}

export interface PluginRuntime {
  dispose?: () => void | Promise<void>
  listeners: Map<string, Set<(payload: PetEventPayload) => void>>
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
    ...(record.error !== undefined ? { error: { ...record.error } } : {}),
  }
}

export class PluginRegistry {
  private readonly commandList: RegisteredCommand[] = []
  private readonly pluginMap = new Map<string, PluginRecord>()
  private readonly runtimeMap = new Map<string, PluginRuntime>()
  private readonly errorList: PluginError[] = []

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

  getRuntime(id: string): PluginRuntime | undefined {
    return this.runtimeMap.get(id)
  }

  pluginDir(id: string): string | undefined {
    return this.pluginMap.get(id)?.dir
  }

  addPlugin(meta: PluginMeta, pending: PendingCommand[], runtime?: PluginRuntime): void {
    pending.forEach((cmd, index) => {
      this.commandList.push({
        id: `${meta.id}:${index}`,
        pluginId: meta.id,
        label: cmd.label,
        icon: cmd.icon ?? meta.icon,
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
    return this.commandList.map(({ id, pluginId, label, icon }) => ({ id, pluginId, label, icon }))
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
      } catch {
        // 插件事件回调异常不扩散到宿主
      }
    }
  }

  async dispose(): Promise<void> {
    const runtimes = [...this.runtimeMap.values()]
    this.runtimeMap.clear()
    this.commandList.length = 0
    this.pluginMap.clear()
    for (const runtime of runtimes) {
      for (const set of runtime.listeners.values()) set.clear()
      if (runtime.dispose !== undefined) {
        try {
          await runtime.dispose()
        } catch {
          // 卸载钩子异常不阻断整体卸载
        }
      }
    }
  }
}
