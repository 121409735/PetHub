import { existsSync } from 'node:fs'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadPlugins, type PluginServices } from './loader'
import type { PluginError } from './types'

const FIXTURES_ROOT = join(process.cwd(), 'apps', 'shell', 'tests', 'fixtures', 'plugins')
const PANEL_FIXTURES_ROOT = join(
  process.cwd(),
  'apps',
  'shell',
  'tests',
  'fixtures',
  'plugins-panel',
)
const HTTP_FIXTURES_ROOT = join(process.cwd(), 'apps', 'shell', 'tests', 'fixtures', 'plugins-http')
const LIFECYCLE_FIXTURES_ROOT = join(
  process.cwd(),
  'apps',
  'shell',
  'tests',
  'fixtures',
  'plugins-lifecycle',
)
const HOTKEY_FIXTURES_ROOT = join(
  process.cwd(),
  'apps',
  'shell',
  'tests',
  'fixtures',
  'plugins-hotkey',
)
const EMOTE_FIXTURES_ROOT = join(
  process.cwd(),
  'apps',
  'shell',
  'tests',
  'fixtures',
  'plugins-emote',
)
const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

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
      uiEntry: UI_ENTRY,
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
    expect(registry.getPlugin('runtime-throw')).toMatchObject({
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
      uiEntry: UI_ENTRY,
      log: () => {},
    })
    expect(registry.menuCommands()).toEqual([])
    expect(registry.errors).toEqual([])
  })

  it('带动画面板的插件生成 panel.js，并把 ui.panel / ui.toast 交给 handlers', async () => {
    const opened: Array<{ pluginId: string; request: unknown }> = []
    const toasted: Array<{ pluginId: string; message: string }> = []
    const registry = await loadPlugins({
      roots: [PANEL_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: (pluginId, request) => opened.push({ pluginId, request }),
        toast: (pluginId, message) => toasted.push({ pluginId, message }),
        say: () => {},
        emote: () => {},
        notify: () => {},
        reportError: () => {},
      },
    })

    expect(registry.errors).toEqual([])
    expect(registry.menuCommands()).toEqual([
      { id: 'panel-demo:0', pluginId: 'panel-demo', label: '打开面板', icon: 'panel' },
      { id: 'panel-demo:1', pluginId: 'panel-demo', label: '提示', icon: 'panel' },
      { id: 'panel-demo:2', pluginId: 'panel-demo', label: '带尺寸面板', icon: 'panel' },
      { id: 'panel-demo:3', pluginId: 'panel-demo', label: '坏尺寸', icon: 'panel' },
    ])
    expect(existsSync(join(buildDir, 'panel-demo', 'index.cjs'))).toBe(true)
    const panelOutfile = join(buildDir, 'panel-demo', 'panel.js')
    expect(existsSync(panelOutfile)).toBe(true)
    const panelSource = await readFile(panelOutfile, 'utf8')
    expect(panelSource).toContain('__PET_RUNTIME__')
    expect(panelSource).not.toContain('react.production.min.js')

    registry.findCommand('panel-demo:0')?.run()
    registry.findCommand('panel-demo:1')?.run()
    registry.findCommand('panel-demo:2')?.run()
    expect(() => registry.findCommand('panel-demo:3')?.run()).toThrow('width 必须是正数')
    expect(opened).toEqual([
      {
        pluginId: 'panel-demo',
        request: { panelId: 'main', title: 'Demo', props: { value: 1 } },
      },
      {
        pluginId: 'panel-demo',
        request: { panelId: 'sized', props: {}, width: 520, height: 600 },
      },
    ])
    expect(toasted).toEqual([{ pluginId: 'panel-demo', message: '你好' }])
  })

  it('把 pet.http / pet.storage 绑定到当前插件 id 与 permissions', async () => {
    const httpCalls: Array<{ pluginId: string; permissions: readonly string[]; request: unknown }> =
      []
    const store = new Map<string, unknown>()
    const toasted: Array<{ pluginId: string; message: string }> = []
    const registry = await loadPlugins({
      roots: [HTTP_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: () => {},
        toast: (pluginId, message) => toasted.push({ pluginId, message }),
        say: () => {},
        emote: () => {},
        notify: () => {},
        reportError: () => {},
      },
      services: {
        http: {
          request: async (pluginId, permissions, request) => {
            httpCalls.push({ pluginId, permissions, request })
            return {
              ok: true,
              status: 200,
              statusText: 'OK',
              headers: {},
              body: 'pong',
              url: 'http://127.0.0.1:9/ping',
            }
          },
        },
        storage: {
          get: async (pluginId, key) => store.get(`${pluginId}:${key}`),
          set: async (pluginId, key, value) => {
            store.set(`${pluginId}:${key}`, value)
          },
          remove: async (pluginId, key) => {
            store.delete(`${pluginId}:${key}`)
          },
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
      },
    })

    expect(registry.errors).toEqual([])
    expect(registry.menuCommands()).toEqual([
      { id: 'http-demo:0', pluginId: 'http-demo', label: '请求', icon: 'cloud' },
      { id: 'http-demo:1', pluginId: 'http-demo', label: '存数据', icon: 'cloud' },
    ])

    await registry.findCommand('http-demo:0')?.run()
    await registry.findCommand('http-demo:1')?.run()
    expect(httpCalls).toEqual([
      {
        pluginId: 'http-demo',
        permissions: ['http://127.0.0.1:9'],
        request: 'http://127.0.0.1:9/ping',
      },
    ])
    expect(store.get('http-demo:counter')).toBe(1)
    expect(toasted).toEqual([
      { pluginId: 'http-demo', message: '状态 200' },
      { pluginId: 'http-demo', message: '值 1' },
    ])
  })

  it('未注入宿主服务时调用 pet.http / pet.storage 给出明确错误', async () => {
    const registry = await loadPlugins({
      roots: [HTTP_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: () => {},
        toast: () => {},
        say: () => {},
        emote: () => {},
        notify: () => {},
        reportError: () => {},
      },
    })
    expect(registry.errors).toEqual([])
    await expect(async () => {
      await registry.findCommand('http-demo:0')?.run()
    }).rejects.toThrow('宿主未提供 http 服务')
    await expect(async () => {
      await registry.findCommand('http-demo:1')?.run()
    }).rejects.toThrow('宿主未提供 storage 服务')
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
        uiEntry: UI_ENTRY,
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

  it('绑定 pet.say / pet.on，并在 dispose 后停止分发事件', async () => {
    const probe = (
      globalThis as unknown as {
        __lifecycleProbe?: { events: string[]; disposed: boolean }
      }
    ).__lifecycleProbe ?? { events: [], disposed: false }
    probe.events.length = 0
    probe.disposed = false
    ;(globalThis as unknown as { __lifecycleProbe: typeof probe }).__lifecycleProbe = probe

    const said: Array<{ pluginId: string; message: string }> = []
    const registry = await loadPlugins({
      roots: [LIFECYCLE_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: () => {},
        toast: () => {},
        say: (pluginId, message) => said.push({ pluginId, message }),
        emote: () => {},
        notify: () => {},
        reportError: () => {},
      },
    })

    expect(registry.errors).toEqual([])
    expect(said).toEqual([{ pluginId: 'lifecycle-demo', message: '准备就绪' }])

    registry.emitEvent('lifecycle-demo', {
      type: 'panelClose',
      pluginId: 'lifecycle-demo',
      panelId: 'main',
    })
    expect(probe.events).toEqual(['close:lifecycle-demo:main'])

    await registry.dispose()
    expect(probe.disposed).toBe(true)
    registry.emitEvent('lifecycle-demo', {
      type: 'panelClose',
      pluginId: 'lifecycle-demo',
      panelId: 'main',
    })
    expect(probe.events).toHaveLength(1)
    expect(registry.menuCommands()).toEqual([])
  })

  it('绑定 pet.hotkey 与 pet.clipboard.onChange，卸载时注销快捷键并停止分发', async () => {
    const registered: Array<{
      pluginId: string
      accelerator: string
      handler: () => void
      disposed: boolean
    }> = []
    const services = baseServices({
      register: (pluginId, accelerator, handler) => {
        const record = { pluginId, accelerator, handler, disposed: false }
        registered.push(record)
        return () => {
          record.disposed = true
        }
      },
    })
    const registry = await loadPlugins({
      roots: [HOTKEY_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      services,
    })

    expect(registry.errors).toEqual([])
    expect(registered).toHaveLength(1)
    expect(registered[0]).toMatchObject({
      pluginId: 'hotkey-demo',
      accelerator: 'CommandOrControl+Shift+V',
      disposed: false,
    })

    registered[0].handler()
    const probe = hotkeyProbe()
    expect(probe.events).toEqual(['hotkey'])

    registry.emitClipboardEntry({ id: 'e1', text: '第一条', at: 1 })
    expect(probe.clipboard).toEqual(['第一条'])

    await registry.dispose()
    expect(registered[0].disposed).toBe(true)
    registry.emitClipboardEntry({ id: 'e2', text: '卸载后', at: 2 })
    expect(probe.clipboard).toEqual(['第一条'])
  })

  it('pet.hotkey 冲突时经 reportError 报到插件管理器，插件本身仍可用', async () => {
    const reported: Array<{ pluginId: string; message: string }> = []
    const services = baseServices({
      register: () => {
        throw new Error('快捷键「CommandOrControl+Shift+V」注册失败，可能已被其他软件占用')
      },
    })
    const registry = await loadPlugins({
      roots: [HOTKEY_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: () => {},
        toast: () => {},
        say: () => {},
        emote: () => {},
        notify: () => {},
        reportError: (pluginId, message) => reported.push({ pluginId, message }),
      },
      services,
    })

    expect(registry.errors).toEqual([])
    expect(reported).toHaveLength(1)
    expect(reported[0].pluginId).toBe('hotkey-demo')
    expect(reported[0].message).toContain('占用')
    expect(hotkeyProbe().error).toContain('占用')
    expect(registry.findCommand('hotkey-demo:0')).toBeDefined()
  })
  it('pet.emote/pet.notify 校验并转发，onPanelMessage 在卸载后不再收到消息', async () => {
    const emotes: Array<{ action: string | null; persist: boolean }> = []
    const notices: Array<{ title: string; body?: string }> = []
    const registry = await loadPlugins({
      roots: [EMOTE_FIXTURES_ROOT],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: () => {},
        toast: () => {},
        say: () => {},
        emote: (_pluginId, action, options) =>
          emotes.push({ action, persist: options?.persist === true }),
        notify: (_pluginId, title, body) =>
          notices.push(body === undefined ? { title } : { title, body }),
        reportError: () => {},
      },
      services: baseServices({ register: () => () => {} }),
    })

    expect(registry.errors).toEqual([])
    const run = (label: string): void => {
      const command = registry.commands.find((item) => item.label === label)
      expect(command).toBeDefined()
      void command?.run()
    }
    run('覆盖姿态')
    run('持久姿态')
    run('还原姿态')
    run('通知')
    expect(emotes).toEqual([
      { action: 'stretch', persist: false },
      { action: 'read', persist: true },
      { action: null, persist: false },
    ])
    expect(notices).toEqual([{ title: '番茄钟完成', body: '休息一下' }])
    expect(() => run('坏姿态')).toThrow('不支持的姿态')
    expect(() => run('坏选项')).toThrow('options 必须是对象')
    expect(() => run('坏持久')).toThrow('persist 必须是布尔值')
    expect(() => run('坏通知')).toThrow('非空消息')

    const probe = (
      globalThis as unknown as {
        __emoteProbe: { panelMessages: Array<{ action: string; payload: unknown }> }
      }
    ).__emoteProbe
    registry.emitPanelMessage('emote-demo', 'start', { at: 1 })
    expect(probe.panelMessages).toEqual([{ action: 'start', payload: { at: 1 } }])

    await registry.dispose()
    registry.emitPanelMessage('emote-demo', 'start', { at: 2 })
    expect(probe.panelMessages).toHaveLength(1)
  })
})
function hotkeyProbe(): { events: string[]; clipboard: string[]; error: string } {
  return (
    globalThis as unknown as {
      __hotkeyProbe: { events: string[]; clipboard: string[]; error: string }
    }
  ).__hotkeyProbe
}

function baseServices(hotkey: PluginServices['hotkey']): PluginServices {
  return {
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
    hotkey,
    avatar: {
      list: async () => [],
      active: async () => null,
      activate: async () => {},
    },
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
  }
}
