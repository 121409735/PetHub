import type { MenuCommand } from '../../shared/ipc'
import type { PluginError } from './types'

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

export type PluginStatus = 'loaded' | 'error'

export interface PluginRecord {
  id: string
  status: PluginStatus
  commandCount: number
}

export class PluginRegistry {
  private readonly commandList: RegisteredCommand[] = []
  private readonly pluginMap = new Map<string, PluginRecord>()
  private readonly errorList: PluginError[] = []

  get commands(): readonly RegisteredCommand[] {
    return this.commandList
  }

  get errors(): readonly PluginError[] {
    return this.errorList
  }

  hasPlugin(id: string): boolean {
    return this.pluginMap.has(id)
  }

  getPlugin(id: string): PluginRecord | undefined {
    return this.pluginMap.get(id)
  }

  addPlugin(id: string, pluginIcon: string, pending: PendingCommand[]): void {
    pending.forEach((cmd, index) => {
      this.commandList.push({
        id: `${id}:${index}`,
        pluginId: id,
        label: cmd.label,
        icon: cmd.icon ?? pluginIcon,
        run: cmd.run,
      })
    })
    this.pluginMap.set(id, { id, status: 'loaded', commandCount: pending.length })
  }

  recordError(error: PluginError): void {
    this.errorList.push(error)
    if (this.pluginMap.has(error.pluginId)) return
    this.pluginMap.set(error.pluginId, { id: error.pluginId, status: 'error', commandCount: 0 })
  }

  menuCommands(): MenuCommand[] {
    return this.commandList.map(({ id, pluginId, label, icon }) => ({ id, pluginId, label, icon }))
  }

  findCommand(id: string): RegisteredCommand | undefined {
    return this.commandList.find((cmd) => cmd.id === id)
  }
}
