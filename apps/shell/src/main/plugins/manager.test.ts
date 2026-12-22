import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPluginManager, type PluginManager } from './manager'
import type { PluginRoot } from './loader'

const LIFECYCLE_FIXTURES_ROOT = join(
  process.cwd(),
  'apps',
  'shell',
  'tests',
  'fixtures',
  'plugins-lifecycle',
)
const MESSY_FIXTURES_ROOT = join(process.cwd(), 'apps', 'shell', 'tests', 'fixtures', 'plugins')
const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

let buildDir = ''
let stateDir = ''

beforeAll(async () => {
  buildDir = await mkdtemp(join(tmpdir(), 'pethub-manager-build-'))
  stateDir = await mkdtemp(join(tmpdir(), 'pethub-manager-state-'))
})

afterAll(async () => {
  await rm(buildDir, { recursive: true, force: true })
  await rm(stateDir, { recursive: true, force: true })
})

function createManager(
  roots: PluginRoot[],
  stateName: string,
  revealPlugin: (dir: string) => Promise<void> = async () => {},
): PluginManager {
  return createPluginManager({
    roots,
    buildDir,
    sdkEntry: SDK_ENTRY,
    uiEntry: UI_ENTRY,
    statePath: join(stateDir, `${stateName}.json`),
    handlers: {
      openPanel: () => {},
      toast: () => {},
      say: () => {},
      emote: () => {},
      notify: () => {},
      reportError: () => {},
    },
    services: {
      http: {
        request: async () => ({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: {},
          body: '',
          url: 'http://127.0.0.1/',
        }),
      },
      storage: {
        get: async () => undefined,
        set: async () => {},
        remove: async () => {},
      },
      clipboard: {
        writeText: async () => {},
        readText: async () => '',
        history: async () => [],
        remove: async () => {},
        clear: async () => {},
      },
      hotkey: {
        register: () => () => {},
      },
      avatar: {
        list: async () => [],
        active: async () => null,
        activate: async () => {},
      },
    },
    revealPlugin,
    log: () => {},
  })
}

describe('createPluginManager（热重载与启停）', () => {
  it('重复 reload 不产生重复命令，且每次 reload 先卸载旧插件', async () => {
    const manager = createManager(
      [{ dir: LIFECYCLE_FIXTURES_ROOT, builtin: false }],
      'reload-twice',
    )
    await manager.reload()
    await manager.reload()
    await manager.reload()
    const probe = (
      globalThis as unknown as {
        __lifecycleProbe?: { events: string[]; disposed: boolean }
      }
    ).__lifecycleProbe

    expect(manager.registry.menuCommands()).toEqual([
      {
        id: 'lifecycle-demo:0',
        pluginId: 'lifecycle-demo',
        label: '订阅面板关闭',
        icon: 'loop',
      },
    ])
    expect(probe?.disposed).toBe(true)
    expect((await manager.list()).map((item) => item.id)).toEqual(['lifecycle-demo'])
    await manager.dispose()
  })

  it('禁用后命令消失且持久化，重新启用后恢复', async () => {
    const stateName = 'toggle'
    const manager = createManager([{ dir: LIFECYCLE_FIXTURES_ROOT, builtin: false }], stateName)
    await manager.reload()
    expect(manager.registry.menuCommands()).toHaveLength(1)

    await manager.setEnabled('lifecycle-demo', false)
    expect(manager.registry.menuCommands()).toEqual([])
    const disabledList = await manager.list()
    expect(disabledList).toEqual([
      {
        id: 'lifecycle-demo',
        name: 'Lifecycle Demo',
        version: '0.1.0',
        icon: 'loop',
        builtin: false,
        protected: false,
        enabled: false,
        status: 'disabled',
        commandCount: 0,
        permissions: [],
      },
    ])

    const restarted = createManager([{ dir: LIFECYCLE_FIXTURES_ROOT, builtin: false }], stateName)
    await restarted.reload()
    expect(restarted.registry.menuCommands()).toEqual([])
    await restarted.setEnabled('lifecycle-demo', true)
    expect(restarted.registry.menuCommands()).toHaveLength(1)
    await restarted.dispose()

    await manager.dispose()
  })

  it('protected 插件不可禁用，普通内置插件可启停，未知插件给出明确错误', async () => {
    const protectedRoot = await mkdtemp(join(tmpdir(), 'pethub-manager-protected-'))
    await cp(
      join(LIFECYCLE_FIXTURES_ROOT, 'lifecycle-demo'),
      join(protectedRoot, 'lifecycle-demo'),
      { recursive: true },
    )
    const manifestPath = join(protectedRoot, 'lifecycle-demo', 'plugin.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
    await writeFile(manifestPath, JSON.stringify({ ...manifest, protected: true }))

    const locked = createManager([{ dir: protectedRoot, builtin: true }], 'protected')
    await locked.reload()
    await expect(locked.setEnabled('lifecycle-demo', false)).rejects.toThrow('不可禁用')
    await expect(locked.setEnabled('no-such', false)).rejects.toThrow('未知插件')
    await locked.dispose()

    const toggleable = createManager([{ dir: LIFECYCLE_FIXTURES_ROOT, builtin: true }], 'builtin')
    await toggleable.reload()
    await toggleable.setEnabled('lifecycle-demo', false)
    expect(toggleable.registry.menuCommands()).toEqual([])
    await toggleable.setEnabled('lifecycle-demo', true)
    expect(toggleable.registry.menuCommands()).toHaveLength(1)
    await toggleable.dispose()

    await rm(protectedRoot, { recursive: true, force: true })
  })

  it('错误列表带时间戳与阶段，日志进缓冲区', async () => {
    const manager = createManager([{ dir: MESSY_FIXTURES_ROOT, builtin: false }], 'errors')
    const lines: string[] = []
    const logsManager = createPluginManager({
      roots: [{ dir: MESSY_FIXTURES_ROOT, builtin: false }],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      statePath: join(stateDir, 'errors-logs.json'),
      handlers: {
        openPanel: () => {},
        toast: () => {},
        say: () => {},
        emote: () => {},
        notify: () => {},
        reportError: () => {},
      },
      services: {
        http: {
          request: async () => ({
            ok: false,
            status: 0,
            statusText: '',
            headers: {},
            body: '',
            url: '',
          }),
        },
        storage: { get: async () => undefined, set: async () => {}, remove: async () => {} },
        clipboard: {
          writeText: async () => {},
          readText: async () => '',
          history: async () => [],
          remove: async () => {},
          clear: async () => {},
        },
        hotkey: {
          register: () => () => {},
        },
        avatar: {
          list: async () => [],
          active: async () => null,
          activate: async () => {},
        },
      },
      revealPlugin: async () => {},
      log: (line) => lines.push(line),
    })
    await logsManager.reload()

    const errors = await logsManager.errors()
    expect(errors).toHaveLength(4)
    for (const error of errors) {
      expect(error.at).toBeGreaterThan(0)
      expect(['manifest', 'compile', 'load', 'runtime']).toContain(error.stage)
    }
    expect((await logsManager.list()).find((item) => item.id === 'compile-error')?.status).toBe(
      'error',
    )
    expect((await logsManager.logs()).some((line) => line.includes('已加载 echo-fixture'))).toBe(
      true,
    )
    expect(lines.some((line) => line.includes('compile-error'))).toBe(true)

    manager.recordError({ pluginId: 'lifecycle-demo', stage: 'runtime', message: '运行期炸了' })
    expect(manager.registry.errors).toHaveLength(1)

    await logsManager.dispose()
    await manager.dispose()
  })

  it('清单损坏或缺清单的插件也能禁用、持久化并定位目录', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-manager-broken-'))
    await mkdir(join(root, 'bad-json'))
    await writeFile(join(root, 'bad-json', 'plugin.json'), '{bad json')
    await mkdir(join(root, 'no-manifest'))

    const revealed: string[] = []
    const manager = createManager(
      [{ dir: root, builtin: false }],
      'broken-state.json',
      async (dir) => {
        revealed.push(dir)
      },
    )
    await manager.reload()

    const errorIds = (await manager.errors()).map((error) => error.pluginId).sort()
    expect(errorIds).toEqual(['bad-json', 'no-manifest'])
    const badRecord = (await manager.list()).find((item) => item.id === 'bad-json')
    expect(badRecord?.status).toBe('error')
    expect(badRecord?.name).toBe('bad-json')

    await manager.reveal('bad-json')
    expect(revealed).toEqual([join(root, 'bad-json')])

    await manager.setEnabled('bad-json', false)
    const disabled = (await manager.list()).find((item) => item.id === 'bad-json')
    expect(disabled?.status).toBe('disabled')
    expect(disabled?.enabled).toBe(false)
    expect((await manager.errors()).map((error) => error.pluginId)).toEqual(['no-manifest'])
    await manager.dispose()

    const restarted = createManager([{ dir: root, builtin: false }], 'broken-state.json')
    await restarted.reload()
    expect((await restarted.list()).find((item) => item.id === 'bad-json')?.status).toBe('disabled')
    await restarted.dispose()
    await rm(root, { recursive: true, force: true })
  })
})
