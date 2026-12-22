import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { PluginRoot } from './loader'
import { createPluginManager, type PluginManager } from './manager'
import {
  installPluginFromDirectory,
  listPluginTemplates,
  renderTemplateFiles,
  scaffoldPlugin,
} from './scaffold'

const TEMPLATES_ROOT = join(process.cwd(), 'templates')
const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

const dirs: string[] = []

afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

function createManager(
  root: string,
  buildDir: string,
  scaffold: {
    templatesRoot: string
    userPluginsDir: string
    pickFolder(): Promise<string | null>
  },
): PluginManager {
  const roots: PluginRoot[] = [{ dir: root, builtin: false }]
  return createPluginManager({
    roots,
    buildDir,
    sdkEntry: SDK_ENTRY,
    uiEntry: UI_ENTRY,
    statePath: join(buildDir, 'plugin-state.json'),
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
      storage: { get: async () => undefined, set: async () => {}, remove: async () => {} },
      clipboard: {
        writeText: async () => {},
        readText: async () => '',
        history: async () => [],
        remove: async () => {},
        clear: async () => {},
      },
      hotkey: { register: () => () => {} },
      avatar: { list: async () => [], active: async () => null, activate: async () => {} },
    },
    revealPlugin: async () => {},
    scaffold,
    log: () => {},
  })
}

describe('宿主插件脚手架 scaffold.ts', () => {
  it('列出模板并渲染 http 模板：替换占位符并保留权限声明', () => {
    const templates = listPluginTemplates()
    expect(templates.map((item) => item.id)).toEqual(['basic', 'http'])

    const { id, files } = renderTemplateFiles(TEMPLATES_ROOT, {
      id: 'my-http',
      name: "小'接口",
      icon: 'send',
      template: 'http',
    })
    expect(id).toBe('my-http')
    const manifest = JSON.parse(files['plugin.json'] ?? '') as Record<string, unknown>
    expect(manifest).toMatchObject({
      id: 'my-http',
      name: "小'接口",
      icon: 'send',
      permissions: ['https://api.example.com'],
    })
    expect(files['index.tsx']).toContain("pet.command('小\\'接口'")
    expect(files['index.tsx']).not.toContain('__PLUGIN_')
    expect(files['plugin.json']).not.toContain('__PLUGIN_')
  })

  it('拒绝非法 id、空名称、未知模板与重复 id', () => {
    expect(() => renderTemplateFiles(TEMPLATES_ROOT, { id: 'Bad', name: '工具' })).toThrow(
      '插件 id',
    )
    expect(() => renderTemplateFiles(TEMPLATES_ROOT, { id: 'ok-id', name: '  ' })).toThrow('名称')
    expect(() =>
      renderTemplateFiles(TEMPLATES_ROOT, { id: 'ok-id', name: '工具', template: 'nope' }),
    ).toThrow('未知插件模板')
  })

  it('scaffoldPlugin 落盘并在重复 id 或目录冲突时报错', async () => {
    const userPluginsDir = await tempDir('pethub-scaffold-user-')
    const result = scaffoldPlugin({
      templatesRoot: TEMPLATES_ROOT,
      userPluginsDir,
      input: { id: 'demo-tool', name: '示例工具', template: 'basic' },
    })
    expect(result.dir).toBe(join(userPluginsDir, 'demo-tool'))
    expect(existsSync(join(result.dir, 'plugin.json'))).toBe(true)
    expect(existsSync(join(result.dir, 'index.tsx'))).toBe(true)

    expect(() =>
      scaffoldPlugin({
        templatesRoot: TEMPLATES_ROOT,
        userPluginsDir,
        input: { id: 'demo-tool', name: '示例工具' },
      }),
    ).toThrow('已存在')
    expect(() =>
      scaffoldPlugin({
        templatesRoot: TEMPLATES_ROOT,
        userPluginsDir,
        input: { id: 'other', name: '另一个' },
        reservedIds: ['other'],
      }),
    ).toThrow('id 已存在')
  })

  it('installPluginFromDirectory 校验清单、复制目录并排除 node_modules', async () => {
    const source = await tempDir('pethub-install-src-')
    await writeFile(
      join(source, 'plugin.json'),
      JSON.stringify({
        id: 'local-plugin',
        name: '本地插件',
        version: '0.1.0',
        icon: 'star',
        permissions: [],
      }),
    )
    await writeFile(join(source, 'index.tsx'), 'export default { setup() {} }\n')
    await mkdir(join(source, 'node_modules', 'junk'), { recursive: true })
    await writeFile(join(source, 'node_modules', 'junk', 'a.js'), 'x')

    const userPluginsDir = await tempDir('pethub-install-dst-')
    const result = installPluginFromDirectory({ sourceDir: source, userPluginsDir })
    expect(result).toEqual({ id: 'local-plugin', dir: join(userPluginsDir, 'local-plugin') })
    expect(existsSync(join(result.dir, 'plugin.json'))).toBe(true)
    expect(existsSync(join(result.dir, 'node_modules'))).toBe(false)

    expect(() => installPluginFromDirectory({ sourceDir: source, userPluginsDir })).toThrow(
      '已存在',
    )
    const otherDir = await tempDir('pethub-install-dst2-')
    expect(() =>
      installPluginFromDirectory({
        sourceDir: source,
        userPluginsDir: otherDir,
        reservedIds: ['local-plugin'],
      }),
    ).toThrow('id 已存在')

    const empty = await tempDir('pethub-install-empty-')
    expect(() => installPluginFromDirectory({ sourceDir: empty, userPluginsDir })).toThrow(
      'plugin.json',
    )
  })

  it('manager.scaffold / installFromFolder 创建后立即热加载并可取消', async () => {
    const userPluginsDir = await tempDir('pethub-manager-user-')
    const buildDir = await tempDir('pethub-manager-build-')
    const external = await tempDir('pethub-manager-external-')
    await writeFile(
      join(external, 'plugin.json'),
      JSON.stringify({
        id: 'external-tool',
        name: '外部工具',
        version: '0.1.0',
        icon: 'star',
        permissions: [],
      }),
    )
    await writeFile(
      join(external, 'index.tsx'),
      `export default { setup(pet) { pet.command('外部命令', { icon: 'star', run() {} }) } }\n`,
    )

    let picked: string | null = null
    const manager = createManager(userPluginsDir, buildDir, {
      templatesRoot: TEMPLATES_ROOT,
      userPluginsDir,
      pickFolder: async () => picked,
    })
    await manager.reload()

    expect(manager.templates().map((item) => item.id)).toEqual(['basic', 'http'])
    const created = await manager.scaffold({ id: 'demo-tool', name: '示例工具', template: 'basic' })
    expect(created.dir).toBe(join(userPluginsDir, 'demo-tool'))
    expect((await manager.list()).map((item) => item.id)).toContain('demo-tool')
    expect(manager.registry.menuCommands().some((cmd) => cmd.pluginId === 'demo-tool')).toBe(true)
    await expect(
      manager.scaffold({ id: 'demo-tool', name: '重复', template: 'basic' }),
    ).rejects.toThrow('已存在')

    expect(await manager.installFromFolder()).toBeNull()

    picked = external
    const installed = await manager.installFromFolder()
    expect(installed?.id).toBe('external-tool')
    expect((await manager.list()).map((item) => item.id)).toContain('external-tool')
    expect(manager.registry.menuCommands().some((cmd) => cmd.pluginId === 'external-tool')).toBe(
      true,
    )

    await manager.dispose()
  })

  it('未配置 scaffold 宿主时抛出明确错误', async () => {
    const userPluginsDir = await tempDir('pethub-manager-nohost-')
    const buildDir = await tempDir('pethub-manager-nohost-build-')
    const manager = createPluginManager({
      roots: [{ dir: userPluginsDir, builtin: false }],
      buildDir,
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      statePath: join(buildDir, 'nohost-state.json'),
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
        hotkey: { register: () => () => {} },
        avatar: { list: async () => [], active: async () => null, activate: async () => {} },
      },
      revealPlugin: async () => {},
    })
    await manager.reload()
    await expect(manager.scaffold({ id: 'x-tool', name: 'X' })).rejects.toThrow('模板目录')
    await expect(manager.installFromFolder()).rejects.toThrow('安装目录')
    await manager.dispose()
  })
})
