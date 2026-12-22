import { describe, expect, it } from 'vitest'
import { AVATAR_ACTION_CATALOG, type CommandInfo } from '@pet/plugin-sdk'
import {
  ONE_SHOT_MARGIN_MS,
  RECENT_LIMIT,
  actionClearDelay,
  buildEntries,
  filterEntries,
  findAction,
  groupEntries,
  normalizeRecentKeys,
} from './lib'

const COMMANDS: CommandInfo[] = [
  {
    id: 'command-palette:palette',
    pluginId: 'command-palette',
    label: '命令面板',
    icon: 'command',
    group: '核心',
  },
  { id: 'echo:0', pluginId: 'echo', label: '回声', icon: 'echo' },
]

describe('命令面板条目构建', () => {
  it('命令在前、动作在后，动作带名称/类型/场景/说明', () => {
    const entries = buildEntries(COMMANDS)
    expect(entries).toHaveLength(COMMANDS.length + AVATAR_ACTION_CATALOG.length)

    const first = entries[0]
    expect(first).toMatchObject({
      key: 'cmd:command-palette:palette',
      kind: 'command',
      label: '命令面板',
      detail: 'command-palette · 核心',
      group: '核心',
      commandId: 'command-palette:palette',
    })
    expect(entries[1]).toMatchObject({ key: 'cmd:echo:0', detail: 'echo', group: '插件命令' })

    const eat = entries.find((entry) => entry.key === 'act:eat')
    expect(eat).toMatchObject({
      kind: 'action',
      label: '吃东西',
      detail: '生活 · 饭点提醒、下午茶、插件提示用餐',
      icon: '吃东西',
      group: '动作 · 生活',
      actionId: 'eat',
    })
    expect(eat?.hint).toContain('饭团')
  })

  it('动作条目覆盖目录全部动作，key 唯一', () => {
    const entries = buildEntries(COMMANDS)
    const actionKeys = entries.filter((entry) => entry.kind === 'action').map((entry) => entry.key)
    expect(actionKeys).toEqual(AVATAR_ACTION_CATALOG.map((info) => `act:${info.id}`))
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(entries.length)
  })
})

describe('命令面板搜索与分组', () => {
  const entries = buildEntries(COMMANDS)

  it('按名称、类型、场景、说明与 id 搜索', () => {
    expect(filterEntries(entries, '吃').map((entry) => entry.label)).toEqual(['吃东西'])
    expect(filterEntries(entries, 'listenMusic').map((entry) => entry.label)).toEqual(['听音乐'])
    expect(filterEntries(entries, '休闲').map((entry) => entry.label)).toEqual(['听音乐', '打游戏'])
    expect(filterEntries(entries, 'AI').map((entry) => entry.label)).toEqual(['思考'])
    expect(filterEntries(entries, '音乐').map((entry) => entry.label)).toEqual(['听音乐'])
    expect(filterEntries(entries, 'http')).toEqual([])
    expect(filterEntries(entries, '   ')).toHaveLength(entries.length)
  })

  it('多关键词需全部命中', () => {
    expect(filterEntries(entries, '生活 吃').map((entry) => entry.label)).toEqual(['吃东西'])
    expect(filterEntries(entries, '生活 听音乐')).toEqual([])
    expect(filterEntries(entries, '动作 社交').map((entry) => entry.label)).toEqual(['打招呼'])
  })

  it('最近使用置顶并去重截断，其余按分组顺序排列', () => {
    const recent = [
      'act:eat',
      'act:eat',
      'missing',
      'cmd:echo:0',
      'act:read',
      'act:write',
      'act:cook',
    ]
    const groups = groupEntries(entries, recent)
    expect(groups[0].label).toBe('最近使用')
    expect(groups[0].items.map((entry) => entry.key)).toEqual([
      'act:eat',
      'cmd:echo:0',
      'act:read',
      'act:write',
      'act:cook',
    ])
    expect(groups[0].items).toHaveLength(RECENT_LIMIT)
    const allItems = groups.flatMap((group) => group.items)
    expect(allItems).toHaveLength(entries.length)
    expect(new Set(allItems.map((entry) => entry.key)).size).toBe(entries.length)
    expect(groups.map((group) => group.label)).toContain('动作 · 健康')
  })

  it('无最近使用时不显示该分组', () => {
    const groups = groupEntries(entries, [])
    expect(groups[0].label).toBe('核心')
    expect(groups.some((group) => group.label === '最近使用')).toBe(false)
  })

  it('最近使用记录兼容旧版命令 id 并去重截断', () => {
    expect(normalizeRecentKeys(undefined)).toEqual([])
    expect(normalizeRecentKeys(['http-sender:0', 'act:eat', 'cmd:echo:0', 'act:eat', 3])).toEqual([
      'cmd:http-sender:0',
      'act:eat',
      'cmd:echo:0',
    ])
    expect(normalizeRecentKeys(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toHaveLength(RECENT_LIMIT)
  })
})

describe('动作触发辅助', () => {
  it('findAction 只认目录内的 id', () => {
    expect(findAction('yawn')?.name).toBe('打哈欠')
    expect(findAction('dance')).toBeUndefined()
  })

  it('循环动作不自动复原，非循环动作在播放时长后复原', () => {
    expect(actionClearDelay(findAction('eat')!)).toBeNull()
    expect(actionClearDelay(findAction('read')!)).toBeNull()
    const celebrate = findAction('celebrate')!
    expect(actionClearDelay(celebrate)).toBe(celebrate.durationMs + ONE_SHOT_MARGIN_MS)
    const yawn = findAction('yawn')!
    expect(actionClearDelay(yawn)).toBe(yawn.durationMs + ONE_SHOT_MARGIN_MS)
  })
})
