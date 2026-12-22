import { describe, expect, it } from 'vitest'
import {
  applyPluginEmote,
  clearEmoteOnPanelClose,
  clearEmoteOnPluginUnload,
  type PluginEmote,
} from './pluginEmote'

describe('插件姿态覆盖（pet.emote）生命周期', () => {
  it('设置姿态会覆盖并下发，null 只清除自己设置的覆盖', () => {
    const set = applyPluginEmote(null, 'a', 'eat')
    expect(set).toEqual({ emote: { pluginId: 'a', action: 'eat', persist: false }, emit: 'eat' })

    const other = applyPluginEmote(set.emote, 'b', null)
    expect(other).toEqual({ emote: set.emote })
    expect(other.emit).toBeUndefined()

    const cleared = applyPluginEmote(set.emote, 'a', null)
    expect(cleared).toEqual({ emote: null, emit: null })
  })

  it('persist 标记随动作保存，null 清除时忽略 persist', () => {
    const set = applyPluginEmote(null, 'palette', 'read', true)
    expect(set.emote).toMatchObject({ action: 'read', persist: true })
    const cleared = applyPluginEmote(set.emote, 'palette', null, true)
    expect(cleared).toEqual({ emote: null, emit: null })
  })

  it('面板关闭只复原非持久覆盖', () => {
    const plain: PluginEmote = { pluginId: 'pomodoro', action: 'stretch', persist: false }
    expect(clearEmoteOnPanelClose(plain)).toEqual({ emote: null, emit: null })
    const persistent: PluginEmote = { pluginId: 'palette', action: 'listenMusic', persist: true }
    expect(clearEmoteOnPanelClose(persistent)).toEqual({ emote: persistent })
    expect(clearEmoteOnPanelClose(persistent).emit).toBeUndefined()
  })

  it('插件卸载时无论是否持久都会清除，仍存活的插件不受影响', () => {
    const persistent: PluginEmote = { pluginId: 'palette', action: 'eat', persist: true }
    expect(clearEmoteOnPluginUnload(persistent, () => true)).toEqual({ emote: persistent })
    expect(clearEmoteOnPluginUnload(persistent, () => false)).toEqual({ emote: null, emit: null })
    expect(clearEmoteOnPluginUnload(null, () => false)).toEqual({ emote: null })
  })
})
