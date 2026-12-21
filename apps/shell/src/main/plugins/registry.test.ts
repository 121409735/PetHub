import { describe, expect, it } from 'vitest'
import { PluginRegistry } from './registry'

describe('PluginRegistry', () => {
  it('注册命令时生成稳定 id 并回退到插件 icon', () => {
    const registry = new PluginRegistry()
    registry.addPlugin('echo', 'message', [
      { label: '一', run: () => {} },
      { label: '二', icon: 'star', run: () => {} },
    ])

    const menu = registry.menuCommands()
    expect(menu).toEqual([
      { id: 'echo:0', pluginId: 'echo', label: '一', icon: 'message' },
      { id: 'echo:1', pluginId: 'echo', label: '二', icon: 'star' },
    ])
    expect('run' in menu[0]).toBe(false)
    expect(registry.getPlugin('echo')).toEqual({ id: 'echo', status: 'loaded', commandCount: 2 })
  })

  it('findCommand 返回可执行命令，未知 id 返回 undefined', () => {
    const registry = new PluginRegistry()
    const run = (): void => {}
    registry.addPlugin('echo', 'message', [{ label: '一', run }])
    expect(registry.findCommand('echo:0')?.run).toBe(run)
    expect(registry.findCommand('echo:9')).toBeUndefined()
  })

  it('记录错误不覆盖已加载插件状态，运行时错误仍会入册', () => {
    const registry = new PluginRegistry()
    registry.addPlugin('ok', 'x', [{ label: 'cmd', run: () => {} }])
    registry.recordError({
      pluginId: 'bad',
      stage: 'compile',
      message: '炸了',
      file: 'a\\index.ts',
    })
    registry.recordError({ pluginId: 'ok', stage: 'runtime', message: '执行失败' })

    expect(registry.getPlugin('bad')?.status).toBe('error')
    expect(registry.getPlugin('ok')?.status).toBe('loaded')
    expect(registry.errors).toHaveLength(2)
    expect(registry.hasPlugin('bad')).toBe(true)
  })
})
