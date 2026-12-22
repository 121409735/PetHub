import type { AvatarAction, AvatarAnchor, AvatarManifest, AvatarSize } from '@pet/plugin-sdk'

export type { AvatarAction, AvatarAnchor, AvatarManifest, AvatarSize }

export const AVATAR_ACTIONS: readonly AvatarAction[] = [
  'idle',
  'sleepy',
  'stretch',
  'lookAround',
  'tidy',
  'pet',
  'annoyed',
  'drag',
  'work',
  'lie',
  'walk',
  'eat',
  'drink',
  'cook',
  'read',
  'write',
  'listenMusic',
  'playGame',
  'think',
  'celebrate',
  'heart',
  'wave',
  'yawn',
]

export const AVATAR_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
export const AVATAR_SIZE_MIN = 64
export const AVATAR_SIZE_MAX = 512
export const AVATAR_SIZE_FALLBACK = 128
export const BUILTIN_AVATAR_ID = 'builtin-atlas'
export const BUILTIN_RENDERER = 'atlas'

export type AvatarManifestParseResult =
  { ok: true; manifest: AvatarManifest } | { ok: false; error: string }

export const BUILTIN_AVATAR_MANIFEST: AvatarManifest = {
  schemaVersion: 1,
  id: BUILTIN_AVATAR_ID,
  name: '内置图集形象',
  version: '1.0.0',
  renderer: BUILTIN_RENDERER,
  size: { width: 128, height: 128 },
  anchor: { x: 0.5, y: 1 },
  preview: 'preview.png',
  resources: { atlas: 'pet-atlas.json', image: 'pet-sheet.png' },
  actions: {
    idle: 'idle',
    sleepy: 'sleepy',
    stretch: 'stretch',
    lookAround: 'lookAround',
    tidy: 'tidy',
    pet: 'pet',
    annoyed: 'annoyed',
    drag: 'drag',
    work: 'work',
    lie: 'lie',
    walk: 'walk',
    eat: 'eat',
    drink: 'drink',
    cook: 'cook',
    read: 'read',
    write: 'write',
    listenMusic: 'listenMusic',
    playGame: 'playGame',
    think: 'think',
    celebrate: 'celebrate',
    heart: 'heart',
    wave: 'wave',
    yawn: 'yawn',
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function isSafeRelativePath(value: string): boolean {
  if (value.length === 0 || value.includes('\0')) return false
  if (value.startsWith('/') || value.startsWith('\\')) return false
  if (/^[a-zA-Z]:/.test(value)) return false
  return !value.split(/[\\/]/).some((part) => part === '..')
}

export function clampAvatarSize(size: AvatarSize): AvatarSize {
  const clamp = (value: number): number => {
    if (!Number.isFinite(value) || value < AVATAR_SIZE_MIN || value > AVATAR_SIZE_MAX) {
      return AVATAR_SIZE_FALLBACK
    }
    return Math.round(value)
  }
  return { width: clamp(size.width), height: clamp(size.height) }
}

function isSemver(value: string): boolean {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value)
}

export function parseAvatarManifest(raw: unknown): AvatarManifestParseResult {
  if (!isRecord(raw)) return { ok: false, error: 'avatar.json 必须是 JSON 对象' }
  if (raw.schemaVersion !== 1) {
    return { ok: false, error: 'schemaVersion 必须为 1' }
  }
  if (typeof raw.id !== 'string' || !AVATAR_ID_PATTERN.test(raw.id)) {
    return { ok: false, error: 'id 必须是仅含小写字母、数字与连字符的字符串' }
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) {
    return { ok: false, error: 'name 不能为空' }
  }
  if (typeof raw.version !== 'string' || !isSemver(raw.version)) {
    return { ok: false, error: 'version 必须符合 semver 格式' }
  }
  if (typeof raw.renderer !== 'string' || raw.renderer.trim().length === 0) {
    return { ok: false, error: 'renderer 不能为空' }
  }
  const rawSize = raw.size
  if (
    !isRecord(rawSize) ||
    !isFiniteNumber(rawSize.width) ||
    rawSize.width <= 0 ||
    !isFiniteNumber(rawSize.height) ||
    rawSize.height <= 0
  ) {
    return { ok: false, error: 'size 必须是 { width, height } 且均为正数' }
  }

  let anchor: AvatarAnchor = { x: 0.5, y: 1 }
  if (raw.anchor !== undefined) {
    const rawAnchor = raw.anchor
    if (
      !isRecord(rawAnchor) ||
      !isFiniteNumber(rawAnchor.x) ||
      !isFiniteNumber(rawAnchor.y) ||
      rawAnchor.x < 0 ||
      rawAnchor.x > 1 ||
      rawAnchor.y < 0 ||
      rawAnchor.y > 1
    ) {
      return { ok: false, error: 'anchor 必须是 0..1 之间的 { x, y }' }
    }
    anchor = { x: rawAnchor.x, y: rawAnchor.y }
  }

  let preview: string | undefined
  if (raw.preview !== undefined) {
    if (typeof raw.preview !== 'string' || !isSafeRelativePath(raw.preview)) {
      return { ok: false, error: 'preview 必须是包内相对路径' }
    }
    preview = raw.preview
  }

  let hitMask: string | undefined
  if (raw.hitMask !== undefined) {
    if (typeof raw.hitMask !== 'string' || !isSafeRelativePath(raw.hitMask)) {
      return { ok: false, error: 'hitMask 必须是包内相对路径' }
    }
    hitMask = raw.hitMask
  }

  const resources: Record<string, string> = {}
  if (raw.resources !== undefined) {
    if (!isRecord(raw.resources)) return { ok: false, error: 'resources 必须是对象' }
    for (const [key, value] of Object.entries(raw.resources)) {
      if (typeof value !== 'string' || !isSafeRelativePath(value)) {
        return { ok: false, error: `resources.${key} 必须是包内相对路径` }
      }
      resources[key] = value
    }
  }

  const actions: Partial<Record<AvatarAction, string>> = {}
  if (raw.actions !== undefined) {
    if (!isRecord(raw.actions)) return { ok: false, error: 'actions 必须是对象' }
    for (const [key, value] of Object.entries(raw.actions)) {
      if (!(AVATAR_ACTIONS as readonly string[]).includes(key)) {
        return { ok: false, error: `actions 含未知语义 ${key}` }
      }
      if (typeof value !== 'string' || value.length === 0) {
        return { ok: false, error: `actions.${key} 必须是非空字符串` }
      }
      actions[key as AvatarAction] = value
    }
  }

  return {
    ok: true,
    manifest: {
      schemaVersion: 1,
      id: raw.id,
      name: raw.name,
      version: raw.version,
      renderer: raw.renderer,
      size: clampAvatarSize({ width: rawSize.width, height: rawSize.height }),
      anchor,
      ...(preview !== undefined ? { preview } : {}),
      resources,
      actions,
      ...(hitMask !== undefined ? { hitMask } : {}),
    },
  }
}
