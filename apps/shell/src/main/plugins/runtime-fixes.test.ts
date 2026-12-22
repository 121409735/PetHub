import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPluginBus } from './bus'
import { createPluginManager, type PluginManager } from './manager'
import { loadPlugins, type PluginHandlers } from './loader'

const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

let buildDir = ''
let stateDir = ''

beforeAll(async () => {
  buildDir = await mkdtemp(join(tmpdir(), 'pethub-fixes-build-'))
  stateDir = await mkdtemp(join(tmpdir(), 'pethub-fixes-state-'))
})

afterAll(async () => {
  await rm(buildDir, { recursive: true, force: true })
  await rm(stateDir, { recursive: true, force: true })
})

const handlers: PluginHandlers = {
  openPanel: () => {},
  toast: () => {},
  say: () => {},
  emote: () => {},
  notify: () => {},
  reportError: () => {},
}

function baseServices() {
  return {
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
    hotkey: { register: () => () => {} },
    plugins: {
      list: async () => [],
      setEnabled: async () => {},
      reveal: async () => {},
      errors: async () => [],
      logs: async () => [],
      templates: async () => [],
      scaffold: async () => ({ id: '', dir: '' }),
      installFromFolder: async () => null,
    },
    avatar: {
      list: async () => [],
      active: async () => null,
      activate: async () => {},
    },
  }
}

async function makePlugin(
  root: string,
  dirName: string,
  manifest: Record<string, unknown>,
  source: string,
): Promise<string> {
  const dir = join(root, dirName)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'plugin.json'), JSON.stringify(manifest))
  await writeFile(join(dir, 'index.ts'), source)
  return dir
}

function createManagerFor(
  roots: Array<{ dir: string; builtin: boolean }>,
  name: string,
): PluginManager {
  return createPluginManager({
    roots,
    buildDir,
    sdkEntry: SDK_ENTRY,
    uiEntry: UI_ENTRY,
    statePath: join(stateDir, `${name}.json`),
    handlers,
    services: baseServices(),
    revealPlugin: async () => {},
    log: () => {},
  })
}

describe('插件运行时修复', () => {
  it('用户插件声明 protected 无效，仍可被禁用', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-protected-'))
    try {
      await makePlugin(
        root,
        'user-locked',
        {
          id: 'user-locked',
          name: 'User Locked',
          version: '0.1.0',
          icon: 'lock',
          permissions: [],
          protected: true,
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({ setup(pet) { pet.command('x', { run: () => {} }) } })`,
      )
      const manager = createManagerFor([{ dir: root, builtin: false }], 'user-protected')
      await manager.reload()
      const info = (await manager.list()).find((item) => item.id === 'user-locked')
      expect(info?.protected).toBe(false)
      await manager.setEnabled('user-locked', false)
      expect((await manager.list()).find((item) => item.id === 'user-locked')?.status).toBe(
        'disabled',
      )
      await manager.dispose()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('management 权限门控：未声明时 pet.plugins 抛错，声明后可调用', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-manage-'))
    try {
      await makePlugin(
        root,
        'no-perm',
        {
          id: 'no-perm',
          name: 'No Perm',
          version: '0.1.0',
          icon: 'x',
          permissions: [],
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({
  async setup(pet) { await pet.plugins.list() },
})`,
      )
      await makePlugin(
        root,
        'with-perm',
        {
          id: 'with-perm',
          name: 'With Perm',
          version: '0.1.0',
          icon: 'x',
          permissions: ['management'],
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({
  async setup(pet) { const list = await pet.plugins.list(); pet.log('info', 'count=' + list.length) },
})`,
      )
      const registry = await loadPlugins({
        roots: [root],
        buildDir,
        sdkEntry: SDK_ENTRY,
        uiEntry: UI_ENTRY,
        log: () => {},
        handlers,
        services: baseServices(),
      })
      expect(registry.hasPlugin('no-perm')).toBe(false)
      expect(
        registry.errors.some(
          (error) => error.pluginId === 'no-perm' && error.message.includes('management'),
        ),
      ).toBe(true)
      expect(registry.hasPlugin('with-perm')).toBe(true)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('setup 挂起会超时并按 runtime 错误隔离', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-timeout-'))
    try {
      await makePlugin(
        root,
        'hang',
        { id: 'hang', name: 'Hang', version: '0.1.0', icon: 'x', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({ setup() { return new Promise(() => {}) } })`,
      )
      await makePlugin(
        root,
        'ok',
        { id: 'ok', name: 'Ok', version: '0.1.0', icon: 'x', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({ setup(pet) { pet.command('ok', { run: () => {} }) } })`,
      )
      const registry = await loadPlugins({
        roots: [root],
        buildDir,
        sdkEntry: SDK_ENTRY,
        uiEntry: UI_ENTRY,
        setupTimeoutMs: 50,
        log: () => {},
        handlers,
      })
      expect(registry.hasPlugin('ok')).toBe(true)
      expect(registry.hasPlugin('hang')).toBe(false)
      expect(
        registry.errors.some(
          (error) => error.pluginId === 'hang' && error.message.includes('setup 超时'),
        ),
      ).toBe(true)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('sdk 版本不兼容在 manifest 阶段报错', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-sdk-'))
    try {
      await makePlugin(
        root,
        'old-sdk',
        {
          id: 'old-sdk',
          name: 'Old',
          version: '0.1.0',
          icon: 'x',
          permissions: [],
          sdk: '^0.1',
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({ setup() {} })`,
      )
      await makePlugin(
        root,
        'new-sdk',
        {
          id: 'new-sdk',
          name: 'New',
          version: '0.1.0',
          icon: 'x',
          permissions: [],
          sdk: '^0.2',
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({ setup() {} })`,
      )
      const registry = await loadPlugins({
        roots: [root],
        buildDir,
        sdkEntry: SDK_ENTRY,
        uiEntry: UI_ENTRY,
        log: () => {},
        handlers,
      })
      expect(registry.hasPlugin('new-sdk')).toBe(true)
      expect(
        registry.errors.some(
          (error) => error.pluginId === 'old-sdk' && error.message.includes('不兼容'),
        ),
      ).toBe(true)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('pet.bus：provide / invoke / emit / on 跨插件可用', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-bus-'))
    try {
      await makePlugin(
        root,
        'cap-a',
        {
          id: 'cap-a',
          name: 'Cap A',
          version: '0.1.0',
          icon: 'x',
          permissions: [],
          provides: ['math.add'],
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({
  setup(pet) {
    pet.bus.provide('math.add', (payload) => {
      const { a, b } = payload as { a: number; b: number }
      return a + b
    })
    pet.bus.on('demo.ping', (payload) => {
      const probe = (globalThis as unknown as { __busProbe?: { pings: unknown[] } }).__busProbe
      probe?.pings.push(payload)
    })
  },
})`,
      )
      await makePlugin(
        root,
        'cap-b',
        {
          id: 'cap-b',
          name: 'Cap B',
          version: '0.1.0',
          icon: 'x',
          permissions: [],
          consumes: ['math.add'],
        },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({
  setup(pet) {
    pet.command('sum', {
      run: async () => {
        const result = await pet.bus.invoke('math.add', { a: 2, b: 3 })
        pet.bus.emit('demo.ping', result)
        ;(globalThis as unknown as { __busProbe?: { sum?: unknown; pings: unknown[] } }).__busProbe!.sum = result
      },
    })
  },
})`,
      )
      const probe: { sum?: unknown; pings: unknown[] } = { pings: [] }
      ;(globalThis as unknown as { __busProbe?: typeof probe }).__busProbe = probe
      const bus = createPluginBus()
      const registry = await loadPlugins({
        roots: [root],
        buildDir,
        sdkEntry: SDK_ENTRY,
        uiEntry: UI_ENTRY,
        bus,
        log: () => {},
        handlers,
      })
      expect(registry.errors).toEqual([])
      await registry.findCommand('cap-b:0')?.run()
      expect(probe.sum).toBe(5)
      expect(probe.pings).toEqual([5])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('面板消息桥支持请求-响应（onPanelMessage 返回值透传）', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-invoke-'))
    try {
      await makePlugin(
        root,
        'panel-echo',
        { id: 'panel-echo', name: 'Panel Echo', version: '0.1.0', icon: 'x', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
export default definePlugin({
  setup(pet) {
    pet.onPanelMessage(async (action, payload) => {
      if (action === 'boom') throw new Error('handler failed')
      return { action, payload }
    })
  },
})`,
      )
      const registry = await loadPlugins({
        roots: [root],
        buildDir,
        sdkEntry: SDK_ENTRY,
        uiEntry: UI_ENTRY,
        log: () => {},
        handlers,
      })
      await expect(registry.emitPanelMessage('panel-echo', 'ping', { n: 1 })).resolves.toEqual({
        action: 'ping',
        payload: { n: 1 },
      })
      await expect(registry.emitPanelMessage('panel-echo', 'boom', undefined)).rejects.toThrow(
        'handler failed',
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('保存单个插件源码只重载该插件', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-watch-'))
    try {
      const probe: { alphaSetup: number; betaSetup: number; betaDispose: number } = {
        alphaSetup: 0,
        betaSetup: 0,
        betaDispose: 0,
      }
      ;(globalThis as unknown as { __watchProbe?: typeof probe }).__watchProbe = probe
      const alphaDir = await makePlugin(
        root,
        'alpha',
        { id: 'alpha', name: 'Alpha', version: '0.1.0', icon: 'a', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
const probe = (globalThis as unknown as { __watchProbe: { alphaSetup: number } }).__watchProbe
export default definePlugin({ setup(pet) { probe.alphaSetup += 1; pet.command('alpha-v1', { run: () => {} }) } })`,
      )
      await makePlugin(
        root,
        'beta',
        { id: 'beta', name: 'Beta', version: '0.1.0', icon: 'b', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
const probe = (globalThis as unknown as { __watchProbe: { betaSetup: number; betaDispose: number } }).__watchProbe
export default definePlugin({
  setup(pet) { probe.betaSetup += 1; pet.command('beta', { run: () => {} }) },
  dispose() { probe.betaDispose += 1 },
})`,
      )
      const manager = createManagerFor([{ dir: root, builtin: false }], 'watch-incremental')
      await manager.reload()
      manager.startWatching()
      await writeFile(
        join(alphaDir, 'index.ts'),
        `import { definePlugin } from '@pet/plugin-sdk'
const probe = (globalThis as unknown as { __watchProbe: { alphaSetup: number } }).__watchProbe
export default definePlugin({ setup(pet) { probe.alphaSetup += 1; pet.command('alpha-v2', { run: () => {} }) } })`,
      )
      const deadline = Date.now() + 3000
      while (probe.alphaSetup < 2 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      expect(probe.alphaSetup).toBe(2)
      expect(probe.betaSetup).toBe(1)
      expect(probe.betaDispose).toBe(0)
      expect(
        manager.registry
          .menuCommands()
          .map((command) => command.label)
          .sort(),
      ).toEqual(['alpha-v2', 'beta'])
      await manager.dispose()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('启停单个插件只重载该插件，不重置其它插件', async () => {
    const root = await mkdtemp(join(tmpdir(), 'pethub-fix-reload-'))
    try {
      const probe: { alphaSetup: number; betaSetup: number; betaDispose: number } = {
        alphaSetup: 0,
        betaSetup: 0,
        betaDispose: 0,
      }
      ;(globalThis as unknown as { __incProbe?: typeof probe }).__incProbe = probe
      await makePlugin(
        root,
        'alpha',
        { id: 'alpha', name: 'Alpha', version: '0.1.0', icon: 'a', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
const probe = (globalThis as unknown as { __incProbe: { alphaSetup: number } }).__incProbe
export default definePlugin({
  setup(pet) { probe.alphaSetup += 1; pet.command('alpha', { run: () => {} }) },
  dispose() {},
})`,
      )
      await makePlugin(
        root,
        'beta',
        { id: 'beta', name: 'Beta', version: '0.1.0', icon: 'b', permissions: [] },
        `import { definePlugin } from '@pet/plugin-sdk'
const probe = (globalThis as unknown as { __incProbe: { betaSetup: number; betaDispose: number } }).__incProbe
export default definePlugin({
  setup(pet) { probe.betaSetup += 1; pet.command('beta', { run: () => {} }) },
  dispose() { probe.betaDispose += 1 },
})`,
      )
      const manager = createManagerFor([{ dir: root, builtin: false }], 'incremental')
      await manager.reload()
      expect(probe.alphaSetup).toBe(1)
      expect(probe.betaSetup).toBe(1)

      await manager.setEnabled('alpha', false)
      expect(probe.betaDispose).toBe(0)
      expect(probe.betaSetup).toBe(1)
      expect(manager.registry.findCommand('beta:0')).toBeDefined()
      expect(manager.registry.findCommand('alpha:0')).toBeUndefined()

      await manager.setEnabled('alpha', true)
      expect(probe.alphaSetup).toBe(2)
      expect(probe.betaSetup).toBe(1)
      expect(probe.betaDispose).toBe(0)
      await manager.dispose()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
