import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import {
  importAvatarPackFromDir,
  importAvatarPackFromZip,
  importIncomingZips,
} from './import'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pethub-avatar-import-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function manifest(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id,
    name: `形象 ${id}`,
    version: '1.0.0',
    renderer: 'square',
    size: { width: 128, height: 128 },
    ...extra,
  }
}

function writePackDir(root: string, id: string, extra: Record<string, unknown> = {}): string {
  const dir = join(root, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'avatar.json'), JSON.stringify(manifest(id, extra)), 'utf8')
  return dir
}

function crc32(data: Buffer): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i]
    for (let k = 0; k < 8; k += 1) crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

interface ZipInput {
  name: string
  data: string
  method?: 0 | 8
  externalAttrs?: number
}

function buildZip(entries: ZipInput[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const raw = Buffer.from(entry.data, 'utf8')
    const method = entry.method ?? 0
    const data = method === 8 ? deflateRawSync(raw) : raw
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(crc32(raw), 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(crc32(raw), 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(entry.externalAttrs ?? 0, 38)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)
    offset += 30 + name.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, eocd])
}

function writeZip(root: string, name: string, entries: ZipInput[]): string {
  const path = join(root, name)
  writeFileSync(path, buildZip(entries))
  return path
}

function sampleEntries(id: string, method: 0 | 8 = 0): ZipInput[] {
  return [
    { name: `${id}/`, data: '', method },
    { name: `${id}/avatar.json`, data: JSON.stringify(manifest(id)), method },
    { name: `${id}/info.txt`, data: 'hello 形象', method },
  ]
}

describe('importAvatarPackFromDir', () => {
  it('导入合法文件夹到 avatars 目录', () => {
    const root = makeTempDir()
    const source = writePackDir(join(root, 'incoming'), 'square-copy')
    const avatarsDir = join(root, 'avatars')
    const result = importAvatarPackFromDir(source, avatarsDir)
    expect(result).toEqual({ ok: true, id: 'square-copy', path: join(avatarsDir, 'square-copy') })
    expect(existsSync(join(avatarsDir, 'square-copy', 'avatar.json'))).toBe(true)
    expect(readdirSync(avatarsDir)).toEqual(['square-copy'])
  })

  it('目录名非法时给出人话错误', () => {
    const root = makeTempDir()
    const dir = join(root, 'Bad_Name')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'avatar.json'), JSON.stringify(manifest('Bad_Name')), 'utf8')
    const result = importAvatarPackFromDir(dir, join(root, 'avatars'))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('不是合法形象 id')
  })

  it('清单 id 与目录名不一致 / 缺 avatar.json 时拒绝且不留残留', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const mismatch = writePackDir(join(root, 'incoming'), 'aaa', { id: 'bbb' })
    const r1 = importAvatarPackFromDir(mismatch, avatarsDir)
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.error).toContain('不一致')
    const empty = join(root, 'incoming', 'ccc')
    mkdirSync(empty, { recursive: true })
    const r2 = importAvatarPackFromDir(empty, avatarsDir)
    expect(r2.ok).toBe(false)
    if (!r2.ok) expect(r2.error).toContain('缺少 avatar.json')
    expect(existsSync(avatarsDir) ? readdirSync(avatarsDir) : []).toEqual([])
  })

  it('同名冲突默认拒绝，overwrite 时替换', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const first = writePackDir(join(root, 'v1'), 'same')
    expect(importAvatarPackFromDir(first, avatarsDir).ok).toBe(true)
    const second = writePackDir(join(root, 'v2'), 'same')
    writeFileSync(join(second, 'marker.txt'), 'v2', 'utf8')
    const conflict = importAvatarPackFromDir(second, avatarsDir)
    expect(conflict.ok).toBe(false)
    if (!conflict.ok) expect(conflict.error).toContain('已存在')
    const overwritten = importAvatarPackFromDir(second, avatarsDir, { overwrite: true })
    expect(overwritten.ok).toBe(true)
    expect(existsSync(join(avatarsDir, 'same', 'marker.txt'))).toBe(true)
    expect(readdirSync(avatarsDir)).toEqual(['same'])
  })

  it('源目录已在 avatars 目录内时不复制', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const dir = writePackDir(avatarsDir, 'inplace')
    const result = importAvatarPackFromDir(dir, avatarsDir)
    expect(result.ok).toBe(true)
    expect(readdirSync(avatarsDir)).toEqual(['inplace'])
  })
})

describe('importAvatarPackFromZip', () => {
  it('解压单文件夹 zip（stored）', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const zip = writeZip(root, 'pack.zip', sampleEntries('zip-pack', 0))
    const result = importAvatarPackFromZip(zip, avatarsDir)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.id).toBe('zip-pack')
    expect(existsSync(join(avatarsDir, 'zip-pack', 'info.txt'))).toBe(true)
    expect(readdirSync(avatarsDir)).toEqual(['zip-pack'])
  })

  it('解压 deflate 压缩条目', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const zip = writeZip(root, 'deflate.zip', sampleEntries('zip-deflate', 8))
    const result = importAvatarPackFromZip(zip, avatarsDir)
    expect(result.ok).toBe(true)
    expect(existsSync(join(avatarsDir, 'zip-deflate', 'avatar.json'))).toBe(true)
  })

  it('avatar.json 在 zip 根目录时按清单 id 落盘', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const zip = writeZip(root, 'root.zip', [
      { name: 'avatar.json', data: JSON.stringify(manifest('root-pack')) },
      { name: 'sub/a.txt', data: 'a' },
    ])
    const result = importAvatarPackFromZip(zip, avatarsDir)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.id).toBe('root-pack')
    expect(existsSync(join(avatarsDir, 'root-pack', 'sub', 'a.txt'))).toBe(true)
  })

  it('拒绝路径穿越与绝对路径条目，且不产生残留', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const evil = writeZip(root, 'evil.zip', [
      { name: 'pkg/avatar.json', data: JSON.stringify(manifest('pkg')) },
      { name: '../escape.txt', data: 'boom' },
    ])
    const r1 = importAvatarPackFromZip(evil, avatarsDir)
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.error).toContain('越界')
    expect(existsSync(join(root, 'escape.txt'))).toBe(false)
    const abs = writeZip(root, 'abs.zip', [{ name: '/abs.txt', data: 'boom' }])
    const r2 = importAvatarPackFromZip(abs, avatarsDir)
    expect(r2.ok).toBe(false)
    if (!r2.ok) expect(r2.error).toContain('越界')
    expect(existsSync(avatarsDir) ? readdirSync(avatarsDir) : []).toEqual([])
  })

  it('拒绝符号链接条目', () => {
    const root = makeTempDir()
    const zip = writeZip(root, 'link.zip', [
      { name: 'pkg/avatar.json', data: JSON.stringify(manifest('pkg')) },
      { name: 'pkg/link', data: '/etc/passwd', externalAttrs: (0o120777 << 16) >>> 0 },
    ])
    const result = importAvatarPackFromZip(zip, join(root, 'avatars'))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('符号链接')
  })

  it('非 zip 文件与损坏 zip 给出人话错误', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const bad = join(root, 'not-zip.zip')
    writeFileSync(bad, 'not a zip', 'utf8')
    const r1 = importAvatarPackFromZip(bad, avatarsDir)
    expect(r1.ok).toBe(false)
    if (!r1.ok) expect(r1.error).toContain('不是有效的 zip')
    const broken = writeZip(root, 'broken.zip', sampleEntries('broken'))
    broken
    const truncated = join(root, 'trunc.zip')
    writeFileSync(truncated, buildZip(sampleEntries('trunc')).subarray(0, 20))
    const r2 = importAvatarPackFromZip(truncated, avatarsDir)
    expect(r2.ok).toBe(false)
  })

  it('zip 内清单无效时拒绝且不留残留', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    const zip = writeZip(root, 'badpack.zip', [
      { name: 'badpack/avatar.json', data: JSON.stringify({ schemaVersion: 2, id: 'badpack' }) },
    ])
    const result = importAvatarPackFromZip(zip, avatarsDir)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('schemaVersion')
    expect(existsSync(avatarsDir) ? readdirSync(avatarsDir) : []).toEqual([])
  })

  it('同名 zip 默认拒绝', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    expect(importAvatarPackFromZip(writeZip(root, 'a.zip', sampleEntries('dup')), avatarsDir).ok).toBe(true)
    const second = importAvatarPackFromZip(writeZip(root, 'b.zip', sampleEntries('dup')), avatarsDir)
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.error).toContain('已存在')
  })
})

describe('importIncomingZips', () => {
  it('放入 avatars 目录的合法 zip 自动解包并删除 zip', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    mkdirSync(avatarsDir, { recursive: true })
    writeZip(avatarsDir, 'coming.zip', sampleEntries('coming'))
    const report = importIncomingZips(avatarsDir)
    expect(report.imported).toEqual(['coming'])
    expect(report.failed).toEqual([])
    expect(existsSync(join(avatarsDir, 'coming', 'avatar.json'))).toBe(true)
    expect(existsSync(join(avatarsDir, 'coming.zip'))).toBe(false)
  })

  it('坏 zip 改名为 .failed 并报告原因', () => {
    const root = makeTempDir()
    const avatarsDir = join(root, 'avatars')
    mkdirSync(avatarsDir, { recursive: true })
    writeFileSync(join(avatarsDir, 'broken.zip'), 'nope', 'utf8')
    const report = importIncomingZips(avatarsDir)
    expect(report.imported).toEqual([])
    expect(report.failed).toHaveLength(1)
    expect(report.failed[0]?.renamedTo).toBe('broken.zip.failed')
    expect(report.failed[0]?.message).toContain('不是有效的 zip')
    expect(existsSync(join(avatarsDir, 'broken.zip'))).toBe(false)
    expect(existsSync(join(avatarsDir, 'broken.zip.failed'))).toBe(true)
  })
})