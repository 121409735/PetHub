import { describe, expect, it } from 'vitest'
import { createPluginBus } from './bus'

describe('createPluginBus', () => {
  it('provide / invoke 请求-响应，校验载荷并隔离提供者', async () => {
    const bus = createPluginBus()
    const errors: string[] = []
    const busWithErrors = createPluginBus({ onError: (_id, message) => errors.push(message) })
    const dispose = busWithErrors.provide('a', 'math.add', (payload) => {
      const { a, b } = payload as { a: number; b: number }
      return a + b
    })

    await expect(busWithErrors.invoke('b', 'math.add', { a: 2, b: 3 })).resolves.toBe(5)
    busWithErrors.provide('bad', 'bad.return', () => () => 1)
    await expect(busWithErrors.invoke('b', 'bad.return')).rejects.toThrow('返回值')
    expect(() => bus.provide('a', 'bad name', () => 1)).toThrow('name')
    expect(() => busWithErrors.provide('c', 'math.add', () => 0)).toThrow('已被插件「a」占用')

    dispose()
    await expect(busWithErrors.invoke('b', 'math.add', { a: 1, b: 1 })).rejects.toThrow(
      '能力不可用：math.add',
    )
    expect(errors.length).toBeGreaterThan(0)
  })

  it('invoke 超时、提供者卸载后立即失效', async () => {
    const bus = createPluginBus()
    bus.provide('slow', 'slow.op', () => new Promise(() => {}))
    await expect(bus.invoke('caller', 'slow.op', undefined, { timeoutMs: 100 })).rejects.toThrow(
      '调用超时',
    )

    bus.provide('a', 'x.op', () => 1)
    bus.disposePlugin('a')
    await expect(bus.invoke('b', 'x.op')).rejects.toThrow('能力不可用')
  })

  it('emit / on 广播，监听器异常被上报且不扩散', () => {
    const errors: string[] = []
    const bus = createPluginBus({
      onError: (pluginId, message) => errors.push(`${pluginId}:${message}`),
    })
    const seen: unknown[] = []
    bus.on('listener', 'demo.topic', () => {
      throw new Error('listener boom')
    })
    const off = bus.on('listener2', 'demo.topic', (payload) => seen.push(payload))
    expect(() => bus.emit('emitter', 'demo.topic', { n: 1 })).not.toThrow()
    expect(seen).toEqual([{ n: 1 }])
    expect(errors.some((line) => line.includes('listener') && line.includes('boom'))).toBe(true)
    off()
    bus.emit('emitter', 'demo.topic', { n: 2 })
    expect(seen).toEqual([{ n: 1 }])
  })
})
