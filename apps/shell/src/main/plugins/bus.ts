import type { BusHandler, BusInvokeOptions, BusListener } from '@pet/plugin-sdk'
import { withTimeout } from './timeout'

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const DEFAULT_INVOKE_TIMEOUT_MS = 10_000
const MIN_INVOKE_TIMEOUT_MS = 100
const MAX_INVOKE_TIMEOUT_MS = 60_000

export interface PluginBus {
  provide(pluginId: string, name: string, handler: BusHandler): () => void
  invoke(
    callerId: string,
    name: string,
    payload?: unknown,
    options?: BusInvokeOptions,
  ): Promise<unknown>
  emit(pluginId: string, topic: string, payload?: unknown): void
  on(pluginId: string, topic: string, listener: BusListener): () => void
  disposePlugin(pluginId: string): void
  clear(): void
  has(name: string): boolean
  providers(): Array<{ name: string; pluginId: string }>
}

interface Provider {
  pluginId: string
  handler: BusHandler
}

interface ListenerEntry {
  pluginId: string
  listener: BusListener
}

export interface PluginBusOptions {
  onError?: (pluginId: string, message: string) => void
}

function assertName(kind: string, value: unknown): string {
  if (typeof value !== 'string' || !NAME_PATTERN.test(value)) {
    throw new Error(`${kind} 必须是非空标识（字母、数字、点、下划线、连字符）`)
  }
  return value
}

function assertSerializable(label: string, value: unknown): void {
  if (value === undefined) return
  try {
    const serialized = JSON.stringify(value)
    if (serialized === undefined) throw new Error('not serializable')
  } catch {
    throw new Error(`${label} 必须可 JSON 序列化`)
  }
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function createPluginBus(options: PluginBusOptions = {}): PluginBus {
  const providerMap = new Map<string, Provider>()
  const topicListeners = new Map<string, Set<ListenerEntry>>()

  const report = (pluginId: string, message: string): void => {
    try {
      options.onError?.(pluginId, message)
    } catch {
      // 错误上报失败不影响总线
    }
  }

  const removeListener = (topic: string, entry: ListenerEntry): void => {
    const set = topicListeners.get(topic)
    if (set === undefined) return
    set.delete(entry)
    if (set.size === 0) topicListeners.delete(topic)
  }

  return {
    provide(pluginId, rawName, handler) {
      const name = assertName('pet.bus.provide 的 name', rawName)
      if (typeof handler !== 'function') {
        throw new Error('pet.bus.provide 需要处理函数')
      }
      const existing = providerMap.get(name)
      if (existing !== undefined) {
        throw new Error(`能力「${name}」已被插件「${existing.pluginId}」占用`)
      }
      const entry: Provider = { pluginId, handler }
      providerMap.set(name, entry)
      let disposed = false
      return () => {
        if (disposed) return
        disposed = true
        if (providerMap.get(name) === entry) providerMap.delete(name)
      }
    },

    async invoke(callerId, rawName, payload, invokeOptions) {
      const name = assertName('pet.bus.invoke 的 name', rawName)
      assertSerializable('pet.bus.invoke 的 payload', payload)
      const provider = providerMap.get(name)
      if (provider === undefined) {
        throw new Error(`能力不可用：${name}`)
      }
      const requested = invokeOptions?.timeoutMs ?? DEFAULT_INVOKE_TIMEOUT_MS
      const timeoutMs = Math.min(
        MAX_INVOKE_TIMEOUT_MS,
        Math.max(MIN_INVOKE_TIMEOUT_MS, Math.floor(requested)),
      )
      let result: unknown
      try {
        result = await withTimeout(
          Promise.resolve().then(() => provider.handler(payload)),
          timeoutMs,
          `能力「${name}」调用超时（${timeoutMs}ms，调用方 ${callerId}）`,
        )
        assertSerializable(`能力「${name}」的返回值`, result)
      } catch (err) {
        report(provider.pluginId, `能力「${name}」被「${callerId}」调用失败：${errMessage(err)}`)
        throw err
      }
      return result
    },

    emit(_pluginId, rawTopic, payload) {
      const topic = assertName('pet.bus.emit 的 topic', rawTopic)
      assertSerializable('pet.bus.emit 的 payload', payload)
      const set = topicListeners.get(topic)
      if (set === undefined) return
      for (const entry of [...set]) {
        try {
          entry.listener(payload)
        } catch (err) {
          report(entry.pluginId, `bus 监听器异常（${topic}）：${errMessage(err)}`)
        }
      }
    },

    on(pluginId, rawTopic, listener) {
      const topic = assertName('pet.bus.on 的 topic', rawTopic)
      if (typeof listener !== 'function') {
        throw new Error('pet.bus.on 需要回调函数')
      }
      let set = topicListeners.get(topic)
      if (set === undefined) {
        set = new Set()
        topicListeners.set(topic, set)
      }
      const entry: ListenerEntry = { pluginId, listener }
      set.add(entry)
      let disposed = false
      return () => {
        if (disposed) return
        disposed = true
        removeListener(topic, entry)
      }
    },

    disposePlugin(pluginId) {
      for (const [name, provider] of [...providerMap]) {
        if (provider.pluginId === pluginId) providerMap.delete(name)
      }
      for (const [topic, set] of [...topicListeners]) {
        for (const entry of [...set]) {
          if (entry.pluginId === pluginId) set.delete(entry)
        }
        if (set.size === 0) topicListeners.delete(topic)
      }
    },

    clear() {
      providerMap.clear()
      topicListeners.clear()
    },

    has(name) {
      return providerMap.has(name)
    },

    providers() {
      return [...providerMap].map(([name, provider]) => ({
        name,
        pluginId: provider.pluginId,
      }))
    },
  }
}
