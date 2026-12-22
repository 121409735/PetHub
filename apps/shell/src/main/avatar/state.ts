import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { AVATAR_ID_PATTERN, BUILTIN_AVATAR_ID } from '../../shared/avatar'

export interface AvatarStoreState {
  activeId: string
}

export const DEFAULT_AVATAR_STATE: AvatarStoreState = { activeId: BUILTIN_AVATAR_ID }

export function parseAvatarState(raw: string): AvatarStoreState {
  try {
    const data: unknown = JSON.parse(raw)
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
      const activeId = (data as Record<string, unknown>).activeId
      if (typeof activeId === 'string' && AVATAR_ID_PATTERN.test(activeId)) {
        return { activeId }
      }
    }
  } catch {
    // 损坏回退内置形象
  }
  return { ...DEFAULT_AVATAR_STATE }
}

export function loadAvatarState(filePath: string): AvatarStoreState {
  try {
    return parseAvatarState(readFileSync(filePath, 'utf8'))
  } catch {
    return { ...DEFAULT_AVATAR_STATE }
  }
}

export function saveAvatarState(filePath: string, state: AvatarStoreState): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    const tmpPath = `${filePath}.tmp`
    writeFileSync(tmpPath, `${JSON.stringify({ activeId: state.activeId }, null, 2)}\n`, 'utf8')
    renameSync(tmpPath, filePath)
  } catch {
    // 写入失败不影响本次运行
  }
}
