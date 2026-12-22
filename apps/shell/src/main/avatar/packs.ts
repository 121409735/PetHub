import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import {
  BUILTIN_AVATAR_MANIFEST,
  isSafeRelativePath,
  parseAvatarManifest,
  type AvatarManifest,
} from '../../shared/avatar'

export type AvatarPackErrorStage = 'manifest' | 'load'

export interface AvatarPack {
  id: string
  source: 'builtin' | 'user'
  dir: string | null
  manifest: AvatarManifest | null
  error?: { stage: AvatarPackErrorStage; message: string }
}

export function builtinAvatarPack(): AvatarPack {
  return {
    id: BUILTIN_AVATAR_MANIFEST.id,
    source: 'builtin',
    dir: null,
    manifest: BUILTIN_AVATAR_MANIFEST,
  }
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

export function resolvePackFile(packDir: string, relPath: string): string | null {
  if (!isSafeRelativePath(relPath)) return null
  let root: string
  try {
    root = realpathSync(packDir)
  } catch {
    return null
  }
  const target = resolve(root, relPath)
  if (!isInside(root, target)) return null
  try {
    const real = realpathSync(target)
    if (!isInside(root, real)) return null
    if (!statSync(real).isFile()) return null
    return real
  } catch {
    return null
  }
}

export function validateUserPack(dir: string, dirName: string): AvatarPack {
  const pack: AvatarPack = { id: dirName, source: 'user', dir, manifest: null }
  const manifestPath = join(dir, 'avatar.json')
  let raw: string
  try {
    raw = readFileSync(manifestPath, 'utf8')
  } catch {
    pack.error = { stage: 'manifest', message: '缺少 avatar.json' }
    return pack
  }
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (error) {
    pack.error = {
      stage: 'manifest',
      message: `avatar.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
    }
    return pack
  }
  const parsed = parseAvatarManifest(json)
  if (!parsed.ok) {
    pack.error = { stage: 'manifest', message: parsed.error }
    return pack
  }
  const manifest = parsed.manifest
  if (manifest.id !== dirName) {
    pack.error = {
      stage: 'manifest',
      message: `avatar.json 的 id「${manifest.id}」与目录名「${dirName}」不一致`,
    }
    return pack
  }
  for (const [key, rel] of Object.entries(manifest.resources)) {
    if (resolvePackFile(dir, rel) === null) {
      pack.error = {
        stage: 'load',
        message: `resources.${key} 指向的文件不存在或路径越界：${rel}`,
      }
      return pack
    }
  }
  if (manifest.hitMask !== undefined && resolvePackFile(dir, manifest.hitMask) === null) {
    pack.error = {
      stage: 'load',
      message: `hitMask 指向的文件不存在或路径越界：${manifest.hitMask}`,
    }
    return pack
  }
  pack.manifest = manifest
  return pack
}

export function scanUserPacks(avatarsDir: string): AvatarPack[] {
  try {
    mkdirSync(avatarsDir, { recursive: true })
  } catch {
    // 目录创建失败按无用户形象处理
  }
  let names: string[]
  try {
    names = readdirSync(avatarsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
  return names.map((name) => validateUserPack(join(avatarsDir, name), name))
}
