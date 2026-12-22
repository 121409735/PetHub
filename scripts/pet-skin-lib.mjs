import { existsSync, readdirSync, readFileSync } from 'node:fs'

export const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
export const SKINS_DIR = `${ROOT}assets/pet/skins`
export const SKINS_RELEASE_DIR = `${ROOT}release/skins`
export const SKIN_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
export const MAX_PALETTE_COLORS = 12

export function listSkinIds() {
  try {
    return readdirSync(SKINS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(`${SKINS_DIR}/${entry.name}/skin.json`))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

export function loadSkinMeta(id) {
  if (!SKIN_ID_PATTERN.test(id)) throw new Error(`皮肤 id 非法：${id}`)
  const file = `${SKINS_DIR}/${id}/skin.json`
  if (!existsSync(file)) throw new Error(`皮肤不存在：assets/pet/skins/${id}/skin.json`)
  let raw
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(
      `皮肤 ${id} 的 skin.json 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
  }
  if (raw.id !== id) throw new Error(`skin.json 的 id「${String(raw.id)}」与目录名「${id}」不一致`)
  if (typeof raw.name !== 'string' || raw.name.trim() === '') throw new Error(`皮肤 ${id} 缺少名称`)
  if (typeof raw.version !== 'string' || raw.version.trim() === '') {
    throw new Error(`皮肤 ${id} 缺少版本`)
  }
  if (!Array.isArray(raw.palette) || raw.palette.length === 0) {
    throw new Error(`皮肤 ${id} 缺少 palette`)
  }
  if (raw.palette.length > MAX_PALETTE_COLORS) {
    throw new Error(
      `皮肤 ${id} 的 palette 超过 ${MAX_PALETTE_COLORS} 色（当前 ${raw.palette.length} 色）`,
    )
  }
  const palette = []
  const seen = new Set()
  for (const hex of raw.palette) {
    if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
      throw new Error(`皮肤 ${id} 的色值非法：${String(hex)}（应为 #rrggbb）`)
    }
    const normalized = hex.toLowerCase()
    if (seen.has(normalized)) throw new Error(`皮肤 ${id} 的色值重复：${hex}`)
    seen.add(normalized)
    palette.push(normalized)
  }
  return {
    id: raw.id,
    name: raw.name.trim(),
    version: raw.version.trim(),
    palette,
  }
}

export function skinPosesDir(id) {
  return `${SKINS_DIR}/${id}/poses`
}

export function skinOutDir(id) {
  return `${SKINS_RELEASE_DIR}/${id}`
}
