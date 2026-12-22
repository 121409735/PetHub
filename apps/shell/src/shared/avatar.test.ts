import { describe, expect, it } from 'vitest'
import avatarJson from '../renderer/src/assets/avatars/builtin-atlas/avatar.json'
import {
  BUILTIN_AVATAR_MANIFEST,
  clampAvatarSize,
  isSafeRelativePath,
  parseAvatarManifest,
  type AvatarManifest,
} from './avatar'

describe('内置形象包', () => {
  it('avatar.json 文件与共享常量保持一致', () => {
    const parsed = parseAvatarManifest(avatarJson)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.manifest).toEqual(BUILTIN_AVATAR_MANIFEST)
  })
})

const validRaw: Record<string, unknown> = {
  schemaVersion: 1,
  id: 'my-avatar',
  name: '我的形象',
  version: '1.0.0',
  renderer: 'live2d',
  size: { width: 180, height: 220 },
}

describe('isSafeRelativePath', () => {
  it('接受包内相对路径', () => {
    expect(isSafeRelativePath('preview.png')).toBe(true)
    expect(isSafeRelativePath('model/misaki.model3.json')).toBe(true)
    expect(isSafeRelativePath('a\\b\\c.png')).toBe(true)
  })

  it('拒绝绝对路径、盘符、穿越与空路径', () => {
    expect(isSafeRelativePath('')).toBe(false)
    expect(isSafeRelativePath('/etc/passwd')).toBe(false)
    expect(isSafeRelativePath('\\windows\\a.png')).toBe(false)
    expect(isSafeRelativePath('C:\\a.png')).toBe(false)
    expect(isSafeRelativePath('c:/a.png')).toBe(false)
    expect(isSafeRelativePath('../secret.png')).toBe(false)
    expect(isSafeRelativePath('a/../../b.png')).toBe(false)
    expect(isSafeRelativePath('a\0b.png')).toBe(false)
  })
})

describe('clampAvatarSize', () => {
  it('区间内取整保留，超界回退 128', () => {
    expect(clampAvatarSize({ width: 180, height: 220 })).toEqual({ width: 180, height: 220 })
    expect(clampAvatarSize({ width: 180.6, height: 64 })).toEqual({ width: 181, height: 64 })
    expect(clampAvatarSize({ width: 1000, height: 10 })).toEqual({ width: 128, height: 128 })
    expect(clampAvatarSize({ width: Number.NaN, height: 512 })).toEqual({ width: 128, height: 512 })
  })
})

describe('parseAvatarManifest', () => {
  it('合法最小清单：默认 anchor/resources/actions，未知字段忽略', () => {
    const result = parseAvatarManifest({ ...validRaw, futureField: { x: 1 } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.manifest).toEqual({
      schemaVersion: 1,
      id: 'my-avatar',
      name: '我的形象',
      version: '1.0.0',
      renderer: 'live2d',
      size: { width: 180, height: 220 },
      anchor: { x: 0.5, y: 1 },
      resources: {},
      actions: {},
    } satisfies AvatarManifest)
  })

  it('完整清单保留可选字段', () => {
    const result = parseAvatarManifest({
      ...validRaw,
      id: 'misaki',
      anchor: { x: 0.5, y: 0.9 },
      preview: 'preview.png',
      resources: { model: 'misaki/misaki.model3.json' },
      actions: { idle: 'Idle', pet: 'TapBody' },
      hitMask: 'hit-mask.png',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.manifest.preview).toBe('preview.png')
    expect(result.manifest.hitMask).toBe('hit-mask.png')
    expect(result.manifest.anchor).toEqual({ x: 0.5, y: 0.9 })
    expect(result.manifest.resources).toEqual({ model: 'misaki/misaki.model3.json' })
    expect(result.manifest.actions).toEqual({ idle: 'Idle', pet: 'TapBody' })
  })

  it('schemaVersion 与必填字段缺失或类型错误判失败', () => {
    expect(parseAvatarManifest(null).ok).toBe(false)
    expect(parseAvatarManifest([]).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, schemaVersion: 2 }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, name: '  ' }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, version: 'v1' }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, renderer: '' }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, size: { width: 0, height: 100 } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, size: { width: 100 } }).ok).toBe(false)
  })

  it('id 必须是小写字母数字连字符', () => {
    for (const id of ['Bad', 'a_b', '-a', 'a b', '中文', '']) {
      expect(parseAvatarManifest({ ...validRaw, id }).ok).toBe(false)
    }
    expect(parseAvatarManifest({ ...validRaw, id: 'a1-b2' }).ok).toBe(true)
  })

  it('anchor 越界或非数字判失败', () => {
    expect(parseAvatarManifest({ ...validRaw, anchor: { x: 1.2, y: 1 } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, anchor: { x: 0, y: -0.1 } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, anchor: { x: 'a', y: 1 } }).ok).toBe(false)
  })

  it('路径字段拒绝穿越与绝对路径', () => {
    expect(parseAvatarManifest({ ...validRaw, preview: '../a.png' }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, hitMask: '/a.png' }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, resources: { model: '..\\a.json' } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, resources: 'x' }).ok).toBe(false)
  })

  it('actions 只接受语义词汇且动画名为非空字符串', () => {
    expect(parseAvatarManifest({ ...validRaw, actions: { jump: 'Jump' } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, actions: { idle: '' } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, actions: { idle: 1 } }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, actions: [] }).ok).toBe(false)
    expect(parseAvatarManifest({ ...validRaw, actions: { walk: 'Walk' } }).ok).toBe(true)
  })

  it('size 超界被钳制回退默认值', () => {
    const result = parseAvatarManifest({ ...validRaw, size: { width: 4096, height: 300 } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.manifest.size).toEqual({ width: 128, height: 300 })
  })
})
