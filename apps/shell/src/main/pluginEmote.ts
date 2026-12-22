import type { AvatarAction } from '@pet/plugin-sdk'

export interface PluginEmote {
  pluginId: string
  action: AvatarAction
  /** true 时面板关闭不自动复原（命令面板触发的动作），只能由插件主动清除或卸载清理 */
  persist: boolean
}

export interface PluginEmoteTransition {
  emote: PluginEmote | null
  /** 需要下发给宠物窗的姿态；undefined 表示无需通知渲染层 */
  emit?: AvatarAction | null
}

/** 插件调用 pet.emote：null 只清除自己设置过的覆盖，非 null 则覆盖为新的动作 */
export function applyPluginEmote(
  current: PluginEmote | null,
  pluginId: string,
  action: AvatarAction | null,
  persist = false,
): PluginEmoteTransition {
  if (action === null) {
    if (current === null || current.pluginId !== pluginId) return { emote: current }
    return { emote: null, emit: null }
  }
  return { emote: { pluginId, action, persist }, emit: action }
}

/** 面板关闭：非持久覆盖自动复原，持久覆盖（persist）保留 */
export function clearEmoteOnPanelClose(current: PluginEmote | null): PluginEmoteTransition {
  if (current === null || current.persist) return { emote: current }
  return { emote: null, emit: null }
}

/** 插件卸载 / 禁用：无论是否持久都清除它留下的覆盖 */
export function clearEmoteOnPluginUnload(
  current: PluginEmote | null,
  hasPlugin: (pluginId: string) => boolean,
): PluginEmoteTransition {
  if (current === null || hasPlugin(current.pluginId)) return { emote: current }
  return { emote: null, emit: null }
}
