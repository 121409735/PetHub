import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPluginStorage, type PluginStorage } from './storage'

let baseDir = ''
let storage: PluginStorage
let logs: string[] = []

beforeAll(async () => {
  baseDir = await mkdtemp(join(tmpdir(), 'pethub-storage-'))
  storage = createPluginStorage({ baseDir, log: (line) => logs.push(line) })
})

afterAll(async () => {
  await rm(baseDir, { recursive: true, force: true })
})

describe('createPluginStorage', () => {
  it('按插件 id 分文件读写并支持 remove', async () => {
    await storage.set('alpha', 'counter', 3)
    await storage.set('alpha', 'config', { theme: 'purple', list: [1, 2] })

    expect(await storage.get('alpha', 'counter')).toBe(3)
    expect(await storage.get('alpha', 'config')).toEqual({ theme: 'purple', list: [1, 2] })
    expect(await storage.get('alpha', 'missing')).toBeUndefined()

    const raw = JSON.parse(await readFile(join(baseDir, 'alpha.json'), 'utf8')) as unknown
    expect(raw).toEqual({ counter: 3, config: { theme: 'purple', list: [1, 2] } })

    await storage.remove('alpha', 'counter')
    expect(await storage.get('alpha', 'counter')).toBeUndefined()
    expect(await storage.get('alpha', 'config')).toEqual({ theme: 'purple', list: [1, 2] })
  })

  it('A 插件与 B 插件同 key 互不可见', async () => {
    await storage.set('plugin-a', 'shared', 'from-a')
    await storage.set('plugin-b', 'shared', 'from-b')

    expect(await storage.get('plugin-a', 'shared')).toBe('from-a')
    expect(await storage.get('plugin-b', 'shared')).toBe('from-b')
  })

  it('损坏 JSON 文件按空处理且可被后续写入重置', async () => {
    await writeFile(join(baseDir, 'broken.json'), '{bad json', 'utf8')
    logs = []
    expect(await storage.get('broken', 'any')).toBeUndefined()
    expect(logs.some((line) => line.includes('broken') && line.includes('损坏'))).toBe(true)
    const files = await readdir(baseDir)
    expect(files.some((name) => name.startsWith('broken.json.corrupt-'))).toBe(true)

    await storage.set('broken', 'fresh', true)
    expect(await storage.get('broken', 'fresh')).toBe(true)
    const raw = JSON.parse(await readFile(join(baseDir, 'broken.json'), 'utf8')) as unknown
    expect(raw).toEqual({ fresh: true })
  })

  it('非对象 JSON 文件按空处理', async () => {
    await writeFile(join(baseDir, 'array.json'), '[1,2,3]', 'utf8')
    expect(await storage.get('array', 'x')).toBeUndefined()
    await storage.set('array', 'x', 1)
    expect(await storage.get('array', 'x')).toBe(1)
  })

  it('拒绝非法 pluginId / key / 不可序列化值', async () => {
    await expect(storage.get('Bad/Id', 'k')).rejects.toThrow('非法的插件 id')
    await expect(storage.get('../escape', 'k')).rejects.toThrow('非法的插件 id')
    await expect(storage.get('alpha', '')).rejects.toThrow('key 必须是非空字符串')
    await expect(storage.set('alpha', '  ', 1)).rejects.toThrow('key 必须是非空字符串')

    const circular: Record<string, unknown> = {}
    circular.self = circular
    await expect(storage.set('alpha', 'circular', circular)).rejects.toThrow('可 JSON 序列化')
    await expect(storage.set('alpha', 'undef', undefined)).rejects.toThrow('可 JSON 序列化')
    await expect(storage.set('alpha', 'fn', () => 1)).rejects.toThrow('可 JSON 序列化')
  })

  it('超过 1MB 上限时拒绝写入', async () => {
    await expect(storage.set('quota', 'huge', 'x'.repeat(1024 * 1024 + 1))).rejects.toThrow(
      '超过上限',
    )
  })

  it('并发写入按序落盘，value 在调用时快照', async () => {
    const payload = { n: 1 }
    const pending = [
      storage.set('race', 'a', 1),
      storage.set('race', 'b', payload),
      storage.set('race', 'c', 'three'),
    ]
    payload.n = 99
    await Promise.all(pending)

    expect(await storage.get('race', 'a')).toBe(1)
    expect(await storage.get('race', 'b')).toEqual({ n: 1 })
    expect(await storage.get('race', 'c')).toBe('three')
  })
})
