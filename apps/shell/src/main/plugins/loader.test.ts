import { existsSync } from 'node:fs'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadPlugins } from './loader'
import type { PluginError } from './types'

const FIXTURES_ROOT = join(process.cwd(), 'apps', 'shell', 'tests', 'fixtures', 'plugins')
const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')

let buildDir = ''

function findError(errors: readonly PluginError[], pluginId: string): PluginError | undefined {
  return errors.find((error) => error.pluginId === pluginId)
}

beforeAll(async () => {
  buildDir = await mkdtemp(join(tmpdir(), 'pethub-plugins-'))
})

afterAll(async () => {
  if (buildDir !== '') await rm(buildDir, { recursive: true, force: true })
})

describe('loadPlugins（接缝 1：插件加载管线）', () => {
  it('四类 fixtures 一次加载：只保留合法插件命令，其余产出结构化错误', async () => {
    const logs: string[] = []
    const registry = await loadPlugins({
      roots: [FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      log: (line) => logs.push(line),
    })

    expect(registry.menuCommands()).toEqual([
      { id: 'echo-fixture:0', pluginId: 'echo-fixture', label: '打个招呼', icon: 'message' },
    ])
    const command = registry.findCommand('echo-fixture:0')
    expect(command).toBeDefined()
    expect(() => command?.run()).not.toThrow()
    expect(existsSync(join(buildDir, 'echo-fixture', 'index.cjs'))).toBe(true)

    expect(registry.errors).toHaveLength(4)

    const missing = findError(registry.errors, 'missing-field')
    expect(missing?.stage).toBe('manifest')
    expect(missing?.missingFields).toEqual(['version'])
    expect(missing?.file).toContain('missing-field')
    expect(missing?.file).toMatch(/plugin\.json$/)
    expect(missing?.message).toContain('version')

    const compile = findError(registry.errors, 'compile-error')
    expect(compile?.stage).toBe('compile')
    expect(compile?.file).toMatch(/index\.ts$/)
    expect(compile?.message.length).toBeGreaterThan(0)

    const runtime = findError(registry.errors, 'runtime-throw')
    expect(runtime?.stage).toBe('runtime')
    expect(runtime?.message).toContain('boom')
    expect(registry.menuCommands().some((cmd) => cmd.pluginId === 'runtime-throw')).toBe(false)
    expect(registry.getPlugin('runtime-throw')).toEqual({
      id: 'runtime-throw',
      status: 'error',
      commandCount: 0,
    })

    const noManifest = findError(registry.errors, 'no-manifest')
    expect(noManifest?.stage).toBe('manifest')
    expect(noManifest?.file).toMatch(/plugin\.json$/)
    expect(registry.menuCommands().some((cmd) => cmd.pluginId === 'no-manifest')).toBe(false)

    expect(logs.some((line) => line.includes('已加载 echo-fixture'))).toBe(true)
    expect(
      logs.some((line) => line.includes('missing-field') && line.includes('缺失字段: version')),
    ).toBe(true)
  })

  it('不存在的根目录返回空注册表', async () => {
    const registry = await loadPlugins({
      roots: [join(buildDir, 'no-such-root')],
      buildDir,
      sdkEntry: SDK_ENTRY,
      log: () => {},
    })
    expect(registry.menuCommands()).toEqual([])
    expect(registry.errors).toEqual([])
  })

  it('同一插件 id 在两个根目录重复时只注册先加载的，并报重复错误', async () => {
    const tmp = await mkdtemp(join(tmpdir(), 'pethub-dup-'))
    try {
      const rootA = join(tmp, 'root-a')
      const rootB = join(tmp, 'root-b')
      await cp(join(FIXTURES_ROOT, 'valid-echo'), join(rootA, 'echo-a'), { recursive: true })
      await cp(join(FIXTURES_ROOT, 'valid-echo'), join(rootB, 'echo-b'), { recursive: true })

      const registry = await loadPlugins({
        roots: [rootA, rootB],
        buildDir,
        sdkEntry: SDK_ENTRY,
        log: () => {},
      })
      expect(registry.menuCommands()).toHaveLength(1)
      expect(registry.errors).toHaveLength(1)
      expect(registry.errors[0].pluginId).toBe('echo-fixture')
      expect(registry.errors[0].message).toContain('重复')
    } finally {
      await rm(tmp, { recursive: true, force: true })
    }
  })
})
