import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPluginBus } from './bus'
import { loadPlugins, type PluginHandlers } from './loader'

const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

let buildDir = ''

beforeAll(async () => {
  buildDir = await mkdtemp(join(tmpdir(), 'pethub-builtin-build-'))
})

afterAll(async () => {
  await rm(buildDir, { recursive: true, force: true })
})

const handlers: PluginHandlers = {
  openPanel: () => {},
  toast: () => {},
  say: () => {},
  emote: () => {},
  notify: () => {},
  reportError: () => {},
}

describe('内置插件全量加载', () => {
  it('plugins/ 下全部内置插件可编译加载，命令面板与管理器就绪', async () => {
    const registry = await loadPlugins({
      roots: [{ dir: join(process.cwd(), 'plugins'), builtin: true }],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      bus: createPluginBus(),
      log: () => {},
      handlers,
      services: {
        http: {
          request: async () => ({
            ok: true,
            status: 200,
            statusText: 'OK',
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
      },
    })

    expect(registry.errors).toEqual([])
    const ids = registry
      .plugins()
      .map((plugin) => plugin.id)
      .sort()
    expect(ids).toEqual([
      'avatar-switcher',
      'clipboard-history',
      'command-palette',
      'echo',
      'http-sender',
      'json-pretty',
      'live2d-avatar',
      'plugin-manager',
      'pomodoro',
      'translate',
    ])
    expect(registry.hasPlugin('plugin-manager')).toBe(true)
    expect(registry.hasPlugin('command-palette')).toBe(true)
    expect(registry.hasPermission('plugin-manager', 'management')).toBe(true)
    expect(registry.hasPermission('http-sender', 'network.any')).toBe(true)
    await registry.dispose()
  })
})
