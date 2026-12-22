import { describe, expect, it } from 'vitest'
import { PluginRegistry, type PluginMeta } from './registry'

function meta(id: string, extra: Partial<PluginMeta> = {}): PluginMeta {
  return {
    id,
    name: id,
    version: '0.1.0',
    icon: 'message',
    builtin: false,
    protected: false,
    dir: `plugins/${id}`,
    ...extra,
  }
}

describe('PluginRegistry', () => {
  it('注册命令时生成稳定 id 并回退到插件 icon', () => {
    const registry = new PluginRegistry()
    registry.addPlugin(meta('echo'), [
      { label: '一', run: () => {} },
      { label: '二', icon: 'star', run: () => {} },
    ])

    const menu = registry.menuCommands()
    expect(menu).toEqual([
      { id: 'echo:0', pluginId: 'echo', label: '一', icon: 'message' },
      { id: 'echo:1', pluginId: 'echo', label: '二', icon: 'star' },
    ])
    expect('run' in menu[0]).toBe(false)
    expect(registry.getPlugin('echo')).toMatchObject({
      id: 'echo',
      status: 'loaded',
      commandCount: 2,
      name: 'echo',
      version: '0.1.0',
      builtin: false,
    })
    expect(registry.infos()).toEqual([
      {
        id: 'echo',
        name: 'echo',
        version: '0.1.0',
        icon: 'message',
        builtin: false,
        protected: false,
        enabled: true,
        status: 'loaded',
        commandCount: 2,
        permissions: [],
      },
    ])
  })

  it('findCommand 返回可执行命令，未知 id 返回 undefined', () => {
    const registry = new PluginRegistry()
    const run = (): void => {}
    registry.addPlugin(meta('echo'), [{ label: '一', run }])
    expect(registry.findCommand('echo:0')?.run).toBe(run)
    expect(registry.findCommand('echo:9')).toBeUndefined()
  })

  it('禁用记录不出命令，但出现在插件列表里', () => {
    const registry = new PluginRegistry()
    registry.addDisabled(meta('off'))
    expect(registry.menuCommands()).toEqual([])
    expect(registry.hasPlugin('off')).toBe(false)
    expect(registry.pluginDir('off')).toBe('plugins/off')
    expect(registry.infos()).toEqual([
      {
        id: 'off',
        name: 'off',
        version: '0.1.0',
        icon: 'message',
        builtin: false,
        protected: false,
        enabled: false,
        status: 'disabled',
        commandCount: 0,
        permissions: [],
      },
    ])
  })

  it('记录错误不覆盖已加载插件状态，运行时错误仍会入册', () => {
    const registry = new PluginRegistry()
    registry.addPlugin(meta('ok'), [{ label: 'cmd', run: () => {} }])
    registry.recordError({
      pluginId: 'bad',
      stage: 'compile',
      message: '炸了',
      file: 'a\\index.ts',
    })
    registry.recordError({ pluginId: 'ok', stage: 'runtime', message: '执行失败' })

    expect(registry.getPlugin('bad')?.status).toBe('error')
    expect(registry.getPlugin('bad')?.error).toEqual({ stage: 'compile', message: '炸了' })
    expect(registry.getPlugin('ok')?.status).toBe('loaded')
    expect(registry.errors).toHaveLength(2)
    expect(registry.hasPlugin('bad')).toBe(false)
    expect(registry.getPlugin('bad')?.commandCount).toBe(0)
  })

  it('emitEvent 只触发对应插件对应事件的监听', () => {
    const registry = new PluginRegistry()
    const calls: string[] = []
    registry.addPlugin(meta('a'), [], {
      listeners: new Map([
        ['panelClose', new Set([(payload) => calls.push(`a-close-${payload.panelId}`)])],
      ]),
    })
    registry.addPlugin(meta('b'), [], {
      listeners: new Map([['panelOpen', new Set([() => calls.push('b-open')])]]),
    })

    registry.emitEvent('a', { type: 'panelClose', pluginId: 'a', panelId: 'main' })
    registry.emitEvent('b', { type: 'panelOpen', pluginId: 'b', panelId: 'main' })
    registry.emitEvent('a', { type: 'panelOpen', pluginId: 'a', panelId: 'main' })
    expect(calls).toEqual(['a-close-main', 'b-open'])
  })

  it('监听回调抛错不扩散，dispose 后命令清空且事件不再触发', async () => {
    const registry = new PluginRegistry()
    const calls: string[] = []
    registry.addPlugin(meta('a'), [{ label: '一', run: () => {} }], {
      listeners: new Map([
        [
          'panelClose',
          new Set([
            () => {
              throw new Error('listener boom')
            },
          ]),
        ],
      ]),
      dispose: () => {
        calls.push('dispose')
      },
    })

    expect(() =>
      registry.emitEvent('a', { type: 'panelClose', pluginId: 'a', panelId: 'main' }),
    ).not.toThrow()

    await registry.dispose()
    expect(calls).toEqual(['dispose'])
    expect(registry.menuCommands()).toEqual([])
    expect(registry.infos()).toEqual([])
    registry.emitEvent('a', { type: 'panelClose', pluginId: 'a', panelId: 'main' })
    expect(calls).toEqual(['dispose'])
  })
})
