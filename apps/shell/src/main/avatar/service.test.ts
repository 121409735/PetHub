import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BUILTIN_AVATAR_ID } from '../../shared/avatar'
import { createAvatarService, type AvatarRendererInfo, type AvatarServiceError } from './service'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pethub-avatar-service-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function writePack(avatarsDir: string, id: string, manifest: Record<string, unknown>): void {
  const dir = join(avatarsDir, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'avatar.json'), JSON.stringify(manifest), 'utf8')
}

function manifest(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id,
    name: `形象 ${id}`,
    version: '1.0.0',
    renderer: 'atlas',
    size: { width: 128, height: 128 },
    ...extra,
  }
}

function live2dRenderers(): Map<string, AvatarRendererInfo> {
  return new Map([['live2d', { pluginId: 'live2d-avatar', hasBundle: true }]])
}

function makeService(renderers: Map<string, AvatarRendererInfo> = live2dRenderers()) {
  const root = makeTempDir()
  const errors: AvatarServiceError[] = []
  const notices: string[] = []
  let changed = 0
  const service = createAvatarService({
    avatarsDir: join(root, 'avatars'),
    statePath: join(root, 'avatar-state.json'),
    renderers: () => renderers,
    onChanged: () => {
      changed += 1
    },
    recordError: (error) => errors.push(error),
    notify: (message) => notices.push(message),
    log: () => {},
  })
  return {
    service,
    errors,
    notices,
    changed: () => changed,
    statePath: join(root, 'avatar-state.json'),
    avatarsDir: join(root, 'avatars'),
  }
}

describe('avatar 服务', () => {
  it('默认激活内置形象，列表内置在前', () => {
    const { service } = makeService()
    expect(service.state().active?.id).toBe(BUILTIN_AVATAR_ID)
    expect(service.list()[0]?.id).toBe(BUILTIN_AVATAR_ID)
  })

  it('激活用户包后 state 带 manifest 与 baseUrl', () => {
    const { service, avatarsDir, changed } = makeService()
    writePack(
      avatarsDir,
      'misaki',
      manifest('misaki', { renderer: 'live2d', preview: 'preview.png' }),
    )
    service.refresh()
    const before = changed()
    service.activate('misaki', 'test')
    expect(changed()).toBe(before + 1)
    const state = service.state()
    expect(state.active?.id).toBe('misaki')
    expect(state.manifest?.id).toBe('misaki')
    expect(state.scriptUrl).toBe('pethub-plugin://avatar/live2d-avatar/avatar.js')
    expect(state.baseUrl).toBe('pethub-avatar://packs/user/misaki/')
  })

  it('未知/非法/缺渲染插件时激活报人话错误', () => {
    const { service, avatarsDir } = makeService(new Map())
    expect(() => service.activate('nope', 'test')).toThrow('形象不存在')
    const bad = join(avatarsDir, 'bad')
    mkdirSync(bad, { recursive: true })
    writeFileSync(join(bad, 'avatar.json'), '{oops', 'utf8')
    writePack(avatarsDir, 'l2d', manifest('l2d', { renderer: 'live2d' }))
    service.refresh()
    expect(() => service.activate('bad', 'test')).toThrow('不可用')
    expect(() => service.activate('l2d', 'test')).toThrow('缺少渲染插件：live2d')
  })

  it('用户图集皮肤包无需渲染插件即可用并带 baseUrl', () => {
    const { service, avatarsDir } = makeService(new Map())
    writePack(
      avatarsDir,
      'pro-office',
      manifest('pro-office', {
        name: '职场 · 商务',
        preview: 'preview.png',
        resources: { atlas: 'pet-atlas.json', image: 'pet-sheet.png' },
      }),
    )
    const packDir = join(avatarsDir, 'pro-office')
    writeFileSync(join(packDir, 'pet-atlas.json'), '{}', 'utf8')
    writeFileSync(join(packDir, 'pet-sheet.png'), 'x', 'utf8')
    writeFileSync(join(packDir, 'preview.png'), 'x', 'utf8')
    service.refresh()
    const info = service.list().find((item) => item.id === 'pro-office')
    expect(info?.available).toBe(true)
    expect(info?.error).toBeUndefined()
    expect(info?.renderer).toBe('atlas')
    expect(info?.thumbnail).toBe('pethub-avatar://packs/user/pro-office/preview.png')
    service.activate('pro-office', 'test')
    const state = service.state()
    expect(state.active?.id).toBe('pro-office')
    expect(state.scriptUrl).toBeNull()
    expect(state.baseUrl).toBe('pethub-avatar://packs/user/pro-office/')
  })

  it('有渲染插件与 bundle 时 live2d 可用并给出 scriptUrl', () => {
    const renderers = new Map<string, AvatarRendererInfo>([
      ['live2d', { pluginId: 'live2d-avatar', hasBundle: true }],
    ])
    const { service, avatarsDir } = makeService(renderers)
    writePack(avatarsDir, 'l2d', manifest('l2d', { renderer: 'live2d' }))
    service.refresh()
    const info = service.list().find((item) => item.id === 'l2d')
    expect(info?.available).toBe(true)
    service.activate('l2d', 'test')
    expect(service.state().scriptUrl).toBe('pethub-plugin://avatar/live2d-avatar/avatar.js')
  })

  it('应用失败回退内置并记录错误', () => {
    const { service, avatarsDir, errors } = makeService()
    writePack(avatarsDir, 'misaki', manifest('misaki', { renderer: 'live2d' }))
    service.refresh()
    service.activate('misaki', 'test')
    service.reportFailed('misaki', '纹理缺失')
    expect(service.state().active?.id).toBe(BUILTIN_AVATAR_ID)
    expect(errors[0]?.pluginId).toBe('avatar:misaki')
    expect(errors[0]?.stage).toBe('runtime')
  })

  it('内置形象失败只记错误，不再触发回退广播', () => {
    const { service, changed, errors } = makeService()
    service.reportFailed(BUILTIN_AVATAR_ID, '画布不可用')
    expect(changed()).toBe(0)
    expect(service.state().active?.id).toBe(BUILTIN_AVATAR_ID)
    expect(errors[0]?.pluginId).toBe(`avatar:${BUILTIN_AVATAR_ID}`)
  })

  it('状态指向不存在的 id 时启动静默回退内置', () => {
    const root = makeTempDir()
    writeFileSync(join(root, 'avatar-state.json'), '{"activeId":"gone"}', 'utf8')
    const errors: AvatarServiceError[] = []
    const notices: string[] = []
    const service = createAvatarService({
      avatarsDir: join(root, 'avatars'),
      statePath: join(root, 'avatar-state.json'),
      renderers: () => new Map(),
      onChanged: () => {},
      recordError: (error) => errors.push(error),
      notify: (message) => notices.push(message),
      log: () => {},
    })
    expect(service.state().active?.id).toBe(BUILTIN_AVATAR_ID)
    expect(errors).toHaveLength(1)
    expect(notices).toEqual([])
  })

  it('激活中的形象包被删除后 refresh 回退内置', () => {
    const { service, avatarsDir, errors } = makeService()
    writePack(avatarsDir, 'misaki', manifest('misaki', { renderer: 'live2d' }))
    service.refresh()
    service.activate('misaki', 'test')
    rmSync(join(avatarsDir, 'misaki'), { recursive: true, force: true })
    service.refresh()
    expect(service.state().active?.id).toBe(BUILTIN_AVATAR_ID)
    expect(errors.some((error) => error.pluginId === 'avatar:misaki')).toBe(true)
  })

  it('运行时失败与活跃包被删除时 notify 提示，启动失效 id 不提示', () => {
    const { service, avatarsDir, notices } = makeService()
    writePack(avatarsDir, 'misaki', manifest('misaki', { renderer: 'live2d' }))
    service.refresh()
    service.activate('misaki', 'test')
    service.reportFailed('misaki', '纹理缺失')
    expect(notices).toHaveLength(1)
    expect(notices[0]).toContain('纹理缺失')
    expect(notices[0]).toContain('已回退内置形象')

    writePack(avatarsDir, 'other', manifest('other', { renderer: 'live2d' }))
    service.refresh()
    service.activate('other', 'test')
    rmSync(join(avatarsDir, 'other'), { recursive: true, force: true })
    service.refresh()
    expect(notices).toHaveLength(2)
    expect(notices[1]).toContain('形象「other」不存在')
    expect(service.state().active?.id).toBe(BUILTIN_AVATAR_ID)
  })

  it('avatars 目录里的坏 zip 改名 .failed 并记录导入错误', () => {
    const { service, avatarsDir, errors } = makeService()
    mkdirSync(avatarsDir, { recursive: true })
    writeFileSync(join(avatarsDir, 'broken.zip'), 'not a zip', 'utf8')
    service.refresh()
    expect(errors.some((error) => error.pluginId === 'avatar:zip:broken.zip')).toBe(true)
    expect(existsSync(join(avatarsDir, 'broken.zip.failed'))).toBe(true)
  })

  it('resolveUserAsset 只解析用户包内文件', () => {
    const { service, avatarsDir } = makeService()
    writePack(avatarsDir, 'misaki', manifest('misaki', { preview: 'preview.png' }))
    writeFileSync(join(avatarsDir, 'misaki', 'preview.png'), 'x', 'utf8')
    service.refresh()
    expect(service.resolveUserAsset('misaki', 'preview.png')).not.toBeNull()
    expect(service.resolveUserAsset('misaki', '../x.png')).toBeNull()
    expect(service.resolveUserAsset(BUILTIN_AVATAR_ID, 'preview.png')).toBeNull()
  })
})
