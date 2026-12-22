import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

export function parsePluginState(raw: string): string[] {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return []
  const disabled = (data as Record<string, unknown>).disabled
  if (!Array.isArray(disabled)) return []
  return [
    ...new Set(
      disabled.filter((id): id is string => typeof id === 'string' && ID_PATTERN.test(id)),
    ),
  ].sort()
}

export function loadPluginDisabledList(filePath: string): string[] {
  try {
    return parsePluginState(readFileSync(filePath, 'utf8'))
  } catch {
    return []
  }
}

export function savePluginDisabledList(filePath: string, disabled: readonly string[]): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(
      filePath,
      `${JSON.stringify({ disabled: [...disabled].sort() }, null, 2)}\n`,
      'utf8',
    )
  } catch {
    // 状态写入失败不影响本次运行，重启后回到旧状态
  }
}
