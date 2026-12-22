import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolvePackFile, scanUserPacks, validateUserPack } from './packs'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pethub-avatar-packs-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function writePack(root: string, id: string, manifest: Record<string, unknown>, files: string[] = []): string {
  const dir = join(root, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'avatar.json'), JSON.stringify(manifest), 'utf8')
  for (const rel of files) {
    const target = join(dir, rel)
    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, 'x', 'utf8')
  }
  return dir
}

function validManifest(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id,
    name: '测试形象',
    version: '1.0.0',
    renderer: 'atlas',
    size: { width: 128, height: 128 },
    ...extra,
  }
}

describe('validateUserPack', () => {
  it('合法包解析成功', () => {
    const root = makeTempDir()
    const dir = writePack(root, 'demo', validManifest('demo', { resources: { atlas: 'a.json' } }), [
      'a.json',
    ])
    const pack = validateUserPack(dir, 'demo')
    expect(pack.error).toBeUndefined()
    expect(pack.manifest?.name).toBe('测试形象')
  })

  it('缺 avatar.json 或 JSON 非法 → manifest 错误', () => {
    const root = makeTempDir()
    const empty = join(root, 'empty')
    mkdirSync(empty, { recursive: true })
    expect(validateUserPack(empty, 'empty').error?.stage).toBe('manifest')
    const broken = join(root, 'broken')
    mkdirSync(broken, { recursive: true })
    writeFileSync(join(broken, 'avatar.json'), '{oops', 'utf8')
    expect(validateUserPack(broken, 'broken').error?.stage).toBe('manifest')
  })

  it('清单非法或 id 与目录名不一致 → manifest 错误', () => {
    const root = makeTempDir()
    const bad = writePack(root, 'bad', { schemaVersion: 2 })
    expect(validateUserPack(bad, 'bad').error?.message).toContain('schemaVersion')
    const mismatch = writePack(root, 'dir-name', validManifest('other-id'))
    expect(validateUserPack(mismatch, 'dir-name').error?.message).toContain('不一致')
  })

  it('声明资源缺失或穿越 → load 错误', () => {
    const root = makeTempDir()
    const missing = writePack(root, 'missing', validManifest('missing', { resources: { model: 'm.json' } }))
    const pack = validateUserPack(missing, 'missing')
    expect(pack.error?.stage).toBe('load')
    expect(pack.error?.message).toContain('m.json')

    const escape = writePack(root, 'escape', validManifest('escape', { resources: { model: '../x.json' } }))
    expect(validateUserPack(escape, 'escape').error?.stage).toBe('manifest')
  })

  it('hitMask 缺失 → load 错误', () => {
    const root = makeTempDir()
    const dir = writePack(root, 'hit', validManifest('hit', { hitMask: 'mask.png' }))
    expect(validateUserPack(dir, 'hit').error?.stage).toBe('load')
  })
})

describe('scanUserPacks', () => {
  it('扫描目录返回全部子目录包并排序', () => {
    const root = makeTempDir()
    writePack(root, 'beta', validManifest('beta'))
    writePack(root, 'alpha', validManifest('alpha'))
    const packs = scanUserPacks(root)
    expect(packs.map((pack) => pack.id)).toEqual(['alpha', 'beta'])
    expect(packs.every((pack) => pack.error === undefined)).toBe(true)
  })

  it('目录不存在时创建空目录并返回空列表', () => {
    const root = makeTempDir()
    expect(scanUserPacks(join(root, 'avatars'))).toEqual([])
  })
})

describe('resolvePackFile', () => {
  it('包内文件可解析，穿越与缺失返回 null', () => {
    const root = makeTempDir()
    const dir = writePack(root, 'demo', validManifest('demo'), ['sub/a.png'])
    expect(resolvePackFile(dir, 'sub/a.png')).not.toBeNull()
    expect(resolvePackFile(dir, '../demo/avatar.json')).toBeNull()
    expect(resolvePackFile(dir, 'missing.png')).toBeNull()
    expect(resolvePackFile(dir, 'sub')).toBeNull()
  })
})
