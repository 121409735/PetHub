import {
  AVATAR_ACTION_CATALOG,
  AVATAR_ACTION_TYPES,
  type AvatarAction,
  type AvatarActionInfo,
  type CommandInfo,
} from '@pet/plugin-sdk'

export const RECENT_LIMIT = 5
/** 非循环动作播完后的收尾余量，保证末帧完整展示 */
export const ONE_SHOT_MARGIN_MS = 250

export interface PaletteEntry {
  key: string
  kind: 'command' | 'action'
  label: string
  detail: string
  icon: string
  group: string
  /** 悬停提示（动作显示简要说明） */
  hint?: string
  /** 小写搜索文本：名称 / 类型 / 场景 / 说明 / id */
  search: string
  commandId?: string
  actionId?: AvatarAction
}

export interface PaletteGroup {
  label: string
  items: PaletteEntry[]
}

/** 合并宿主命令与宠物动作目录：命令在前，动作按目录顺序排在后面并按类型分组 */
export function buildEntries(
  commands: readonly CommandInfo[],
  catalog: readonly AvatarActionInfo[] = AVATAR_ACTION_CATALOG,
): PaletteEntry[] {
  const entries: PaletteEntry[] = []
  for (const cmd of commands) {
    const hasGroup = cmd.group !== undefined && cmd.group.trim() !== ''
    entries.push({
      key: `cmd:${cmd.id}`,
      kind: 'command',
      label: cmd.label,
      detail: hasGroup ? `${cmd.pluginId} · ${cmd.group}` : cmd.pluginId,
      icon: cmd.icon,
      group: hasGroup ? (cmd.group as string) : '插件命令',
      search: `${cmd.label} ${cmd.pluginId} ${cmd.group ?? ''}`.toLowerCase(),
      commandId: cmd.id,
    })
  }
  for (const info of catalog) {
    const typeLabel = AVATAR_ACTION_TYPES[info.type]
    const group = `动作 · ${typeLabel}`
    entries.push({
      key: `act:${info.id}`,
      kind: 'action',
      label: info.name,
      detail: `${typeLabel} · ${info.scene}`,
      icon: info.name,
      group,
      hint: info.description,
      search:
        `${info.name} ${info.id} ${typeLabel} ${info.scene} ${info.description} ${group}`.toLowerCase(),
      actionId: info.id,
    })
  }
  return entries
}

/** 多关键词与匹配（空格分隔，全部命中才算匹配） */
export function filterEntries(entries: readonly PaletteEntry[], query: string): PaletteEntry[] {
  const words = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '')
  if (words.length === 0) return [...entries]
  return entries.filter((entry) => words.every((word) => entry.search.includes(word)))
}

/** 先放最近使用（去重并截断），其余按出现顺序分组 */
export function groupEntries(
  entries: readonly PaletteEntry[],
  recentKeys: readonly string[],
  recentLimit = RECENT_LIMIT,
): PaletteGroup[] {
  const result: PaletteGroup[] = []
  const byKey = new Map(entries.map((entry) => [entry.key, entry]))
  const used = new Set<string>()
  const recentItems: PaletteEntry[] = []
  for (const key of recentKeys) {
    const item = byKey.get(key)
    if (item === undefined || used.has(item.key)) continue
    recentItems.push(item)
    used.add(item.key)
    if (recentItems.length >= recentLimit) break
  }
  if (recentItems.length > 0) result.push({ label: '最近使用', items: recentItems })

  const buckets = new Map<string, PaletteEntry[]>()
  for (const entry of entries) {
    if (used.has(entry.key)) continue
    const bucket = buckets.get(entry.group)
    if (bucket === undefined) buckets.set(entry.group, [entry])
    else bucket.push(entry)
  }
  for (const [label, items] of buckets) result.push({ label, items })
  return result
}

export function findAction(
  id: string,
  catalog: readonly AvatarActionInfo[] = AVATAR_ACTION_CATALOG,
): AvatarActionInfo | undefined {
  return catalog.find((info) => info.id === id)
}

/** 读取最近使用记录：兼容旧版只存命令 id 的格式，并去重截断 */
export function normalizeRecentKeys(saved: unknown): string[] {
  if (!Array.isArray(saved)) return []
  const keys: string[] = []
  for (const raw of saved) {
    if (typeof raw !== 'string' || raw === '') continue
    const key = raw.startsWith('cmd:') || raw.startsWith('act:') ? raw : `cmd:${raw}`
    if (!keys.includes(key)) keys.push(key)
    if (keys.length >= RECENT_LIMIT) break
  }
  return keys
}

/** 非循环动作播完后需要自动复原的延时；循环动作返回 null（保持到下次选择） */
export function actionClearDelay(info: AvatarActionInfo): number | null {
  return info.loop ? null : info.durationMs + ONE_SHOT_MARGIN_MS
}
