import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface ResolveAppDataDirInput {
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
  dDriveExists?: boolean
  homeDir?: string
}

/**
 * 运行数据目录解析顺序：
 * 1. PETHUB_HOME 环境变量（显式指定，最高优先级）
 * 2. Windows 且存在 D 盘：D:\Data\PetHub（本机存储红线）
 * 3. 其它环境：<用户目录>/PetHubData（不写 C 盘用户目录以外的位置）
 */
export function resolveAppDataDir(input: ResolveAppDataDirInput = {}): string {
  const env = input.env ?? process.env
  const fromEnv = env.PETHUB_HOME?.trim()
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv
  const platform = input.platform ?? process.platform
  const dDriveExists = input.dDriveExists ?? existsSync('D:\\')
  if (platform === 'win32' && dDriveExists) return 'D:\\Data\\PetHub'
  return join(input.homeDir ?? homedir(), 'PetHubData')
}

export const APP_DATA_DIR = resolveAppDataDir()
