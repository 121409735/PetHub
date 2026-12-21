import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

export interface PluginStorage {
  get(pluginId: string, key: string): Promise<unknown>
  set(pluginId: string, key: string, value: unknown): Promise<void>
  remove(pluginId: string, key: string): Promise<void>
}

export interface PluginStorageOptions {
  baseDir: string
  log?: (line: string) => void
}

type Data = Record<string, unknown>

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function assertPluginId(pluginId: unknown): asserts pluginId is string {
  if (typeof pluginId !== 'string' || !PLUGIN_ID_PATTERN.test(pluginId)) {
    throw new Error(`非法的插件 id：${String(pluginId)}`)
  }
}

function assertKey(key: unknown): asserts key is string {
  if (typeof key !== 'string' || key.trim() === '') {
    throw new Error('pet.storage 的 key 必须是非空字符串')
  }
}

function snapshotValue(value: unknown): unknown {
  let serialized: string | undefined
  try {
    serialized = JSON.stringify(value)
  } catch (err) {
    throw new Error(`pet.storage.set 的 value 必须可 JSON 序列化：${errMessage(err)}`, {
      cause: err,
    })
  }
  if (serialized === undefined) {
    throw new Error('pet.storage.set 的 value 必须可 JSON 序列化')
  }
  return JSON.parse(serialized) as unknown
}

export function createPluginStorage(options: PluginStorageOptions): PluginStorage {
  const log = options.log ?? ((line: string) => console.log(line))
  const chains = new Map<string, Promise<void>>()

  function serialize<T>(pluginId: string, task: () => Promise<T>): Promise<T> {
    const prev = chains.get(pluginId) ?? Promise.resolve()
    const result = prev.then(task, task)
    const tail = result.then(
      () => undefined,
      () => undefined,
    )
    chains.set(pluginId, tail)
    void tail.then(() => {
      if (chains.get(pluginId) === tail) chains.delete(pluginId)
    })
    return result
  }

  function filePath(pluginId: string): string {
    return join(options.baseDir, `${pluginId}.json`)
  }

  async function readAll(pluginId: string): Promise<Data> {
    let raw: string
    try {
      raw = await readFile(filePath(pluginId), 'utf8')
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {}
      throw new Error(`读取插件存储失败：${errMessage(err)}`, { cause: err })
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (err) {
      log(`[storage] ${pluginId} 存储文件损坏，已按空处理：${errMessage(err)}`)
      return {}
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      log(`[storage] ${pluginId} 存储文件不是对象，已按空处理`)
      return {}
    }
    return parsed as Data
  }

  async function writeAll(pluginId: string, data: Data): Promise<void> {
    await mkdir(options.baseDir, { recursive: true })
    const file = filePath(pluginId)
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await rename(tmp, file)
  }

  return {
    async get(pluginId, key) {
      assertPluginId(pluginId)
      assertKey(key)
      return serialize(pluginId, async () => {
        const data = await readAll(pluginId)
        return data[key]
      })
    },
    async set(pluginId, key, value) {
      assertPluginId(pluginId)
      assertKey(key)
      const snapshot = snapshotValue(value)
      await serialize(pluginId, async () => {
        const data = await readAll(pluginId)
        data[key] = snapshot
        await writeAll(pluginId, data)
      })
    },
    async remove(pluginId, key) {
      assertPluginId(pluginId)
      assertKey(key)
      await serialize(pluginId, async () => {
        const data = await readAll(pluginId)
        if (!(key in data)) return
        delete data[key]
        await writeAll(pluginId, data)
      })
    },
  }
}
