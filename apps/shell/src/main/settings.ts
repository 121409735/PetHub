import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { MenuStyle, Point } from '../shared/ipc'

export interface PetSettings {
  petPosition?: Point
  menuStyle?: MenuStyle
}

function isPoint(value: unknown): value is Point {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const { x, y } = value as Record<string, unknown>
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)
}

function isMenuStyle(value: unknown): value is MenuStyle {
  return value === 'wheel' || value === 'vertical'
}

export function parseSettings(raw: string): PetSettings {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {}
  const record = data as Record<string, unknown>
  const settings: PetSettings = {}
  if (isPoint(record.petPosition)) {
    settings.petPosition = { x: record.petPosition.x, y: record.petPosition.y }
  }
  if (isMenuStyle(record.menuStyle)) settings.menuStyle = record.menuStyle
  return settings
}

export function loadSettings(filePath: string): PetSettings {
  try {
    return parseSettings(readFileSync(filePath, 'utf8'))
  } catch {
    return {}
  }
}

function updateSettings(filePath: string, patch: Record<string, unknown>): void {
  let data: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      data = parsed as Record<string, unknown>
    }
  } catch {
    data = {}
  }
  Object.assign(data, patch)
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  } catch {
    // 配置写入失败不影响本次运行
  }
}

export function savePetPosition(filePath: string, position: Point): void {
  updateSettings(filePath, {
    petPosition: { x: Math.round(position.x), y: Math.round(position.y) },
  })
}

export function saveMenuStyle(filePath: string, style: MenuStyle): void {
  updateSettings(filePath, { menuStyle: style })
}
