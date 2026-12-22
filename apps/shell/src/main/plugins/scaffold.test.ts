import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  renderPluginFiles,
  scaffoldPlugin,
  validatePluginId,
} from '../../../../../scripts/create-plugin.mjs'
import { loadPlugins, type PluginServices } from './loader'

const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

const dirs: string[] = []

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

function baseServices(): PluginServices {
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
    hotkey: { register: () => () => {} },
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

describe('create-plugin 模板脚手架', () => {
  it('校验插件 id 与名称', () => {
    expect(validatePluginId('my-tool')).toBeNull()
    expect(validatePluginId('MyTool')).not.toBeNull()
    expect(validatePluginId('../evil')).not.toBeNull()
    expect(() => renderPluginFiles({ id: 'ok-id', name: '  ' })).toThrow('名称')
    expect(() => renderPluginFiles({ id: 'ok-id', name: '工具', icon: 'NOT VALID' })).toThrow(
      '图标',
    )
  })

  it('生成清单与入口文件，占位符全部替换', () => {
    const files = renderPluginFiles({ id: 'demo-tool', name: "小'工具", icon: 'star' })
    const manifest = JSON.parse(files['plugin.json']) as Record<string, unknown>
    expect(manifest).toEqual({
      id: 'demo-tool',
      name: "小'工具",
      version: '0.1.0',
      icon: 'star',
      permissions: [],
      sdk: '^0.2',
    })
    expect(files['index.tsx']).toContain("pet.command('小\\'工具'")
    expect(files['index.tsx']).not.toContain('__PLUGIN_')
  })

  it('脚手架产物能被宿主加载、注册命令并打开面板', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pethub-scaffold-'))
    dirs.push(dir)
    const buildDir = await mkdtemp(join(tmpdir(), 'pethub-scaffold-build-'))
    dirs.push(buildDir)

    const { targetDir, files } = scaffoldPlugin({
      id: 'demo-tool',
      name: '示例工具',
      dir,
    })
    expect(files.sort()).toEqual(['index.tsx', 'plugin.json'])
    expect(existsSync(join(targetDir, 'plugin.json'))).toBe(true)
    expect(() => scaffoldPlugin({ id: 'demo-tool', name: '示例工具', dir })).toThrow('已存在')

    const opened: Array<{ pluginId: string; panelId: string; width?: number; height?: number }> = []
    const registry = await loadPlugins({
      roots: [dir],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      log: () => {},
      handlers: {
        openPanel: (pluginId, request) =>
          opened.push({
            pluginId,
            panelId: request.panelId,
            ...(request.width !== undefined ? { width: request.width } : {}),
            ...(request.height !== undefined ? { height: request.height } : {}),
          }),
        toast: () => {},
        say: () => {},
        emote: () => {},
        notify: () => {},
        reportError: () => {},
      },
      services: baseServices(),
    })

    expect(registry.errors).toEqual([])
    expect(registry.infos()).toMatchObject([
      { id: 'demo-tool', name: '示例工具', status: 'loaded' },
    ])
    const command = registry.findCommand('demo-tool:0')
    expect(command?.label).toBe('示例工具')
    await command?.run()
    expect(opened).toEqual([{ pluginId: 'demo-tool', panelId: 'main', width: 360, height: 300 }])
    const panelSource = await readFile(join(buildDir, 'demo-tool', 'panel.js'), 'utf8')
    expect(panelSource).toContain('MainPanel')
    await registry.dispose()
  })
})
