import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  PANEL_MAX_SIZE,
  PANEL_MAX_ZOOM,
  PANEL_MIN_SIZE,
  PANEL_MIN_ZOOM,
  PANEL_SIZE,
  type Size,
} from '../shared/ipc'

export type PanelSizeMap = Record<string, Size>

export function clampPanelSize(size: Size): Size {
  const width = Math.min(PANEL_MAX_SIZE.width, Math.max(PANEL_MIN_SIZE.width, size.width))
  const height = Math.min(PANEL_MAX_SIZE.height, Math.max(PANEL_MIN_SIZE.height, size.height))
  return { width: Math.round(width), height: Math.round(height) }
}

export function clampPanelZoom(current: number, delta: number): number {
  if (!Number.isFinite(delta)) return current
  const next = Math.min(PANEL_MAX_ZOOM, Math.max(PANEL_MIN_ZOOM, current + delta))
  return Math.round(next * 100) / 100
}

export function panelSizeKey(pluginId: string, panelId: string): string {
  return `${pluginId}:${panelId}`
}

function isSize(value: unknown): value is Size {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const { width, height } = value as Record<string, unknown>
  return (
    typeof width === 'number' &&
    Number.isFinite(width) &&
    width > 0 &&
    typeof height === 'number' &&
    Number.isFinite(height) &&
    height > 0
  )
}

export function parsePanelSizes(raw: string): PanelSizeMap {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {}
  const sizes: PanelSizeMap = {}
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (isSize(value)) sizes[key] = clampPanelSize(value)
  }
  return sizes
}

export function loadPanelSizes(filePath: string): PanelSizeMap {
  try {
    return parsePanelSizes(readFileSync(filePath, 'utf8'))
  } catch {
    return {}
  }
}

export function savePanelSize(filePath: string, key: string, size: Size): void {
  const sizes = loadPanelSizes(filePath)
  sizes[key] = clampPanelSize(size)
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, `${JSON.stringify(sizes, null, 2)}\n`, 'utf8')
  } catch {
    // 尺寸记忆写盘失败不影响本次运行
  }
}

export function resolvePanelSize(
  declared: { width?: number; height?: number } | undefined,
  remembered: Size | undefined,
): Size {
  if (remembered !== undefined) return clampPanelSize(remembered)
  return clampPanelSize({
    width: declared?.width ?? PANEL_SIZE.width,
    height: declared?.height ?? PANEL_SIZE.height,
  })
}
