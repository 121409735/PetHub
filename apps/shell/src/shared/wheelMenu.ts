import type { MenuCommand, MenuStyle } from './ipc'

export const WHEEL_MENU_SIZE = { width: 360, height: 360 } as const
export const WHEEL_RADIUS = 128
export const WHEEL_ITEM_RADIUS = 28
export const WHEEL_MAX_ITEMS = 12
export const WHEEL_FIXED_ACTIONS = 4

export interface WheelPoint {
  x: number
  y: number
}

export type WheelItemAction = 'about' | 'hide' | 'menuStyle' | 'quit'

export interface WheelRingItem {
  key: string
  kind: 'command' | 'action' | 'overflow'
  label: string
  icon: string
  commandId?: string
  action?: WheelItemAction
  hiddenCount?: number
}

export interface WheelPlan {
  items: WheelRingItem[]
  visibleCommands: MenuCommand[]
  hiddenCommands: MenuCommand[]
}

/**
 * 规划轮盘槽位：固定动作（关于 / 收进托盘 / 切换菜单样式 / 退出）恒占 4 格；
 * 插件命令溢出时保留 1 格给「更多」，点击后进入搜索面板收纳其余命令。
 */
export function planWheelMenu(commands: MenuCommand[], style: MenuStyle = 'wheel'): WheelPlan {
  const pluginCapacity = WHEEL_MAX_ITEMS - WHEEL_FIXED_ACTIONS
  const overflow = commands.length > pluginCapacity
  const visibleCount = overflow ? pluginCapacity - 1 : commands.length
  const visibleCommands = commands.slice(0, visibleCount)
  const hiddenCommands = commands.slice(visibleCount)

  const items: WheelRingItem[] = visibleCommands.map((cmd) => ({
    key: `cmd:${cmd.id}`,
    kind: 'command',
    label: cmd.label,
    icon: cmd.icon,
    commandId: cmd.id,
  }))

  if (hiddenCommands.length > 0) {
    items.push({
      key: 'overflow',
      kind: 'overflow',
      label: `更多（${hiddenCommands.length}）`,
      icon: 'more',
      hiddenCount: hiddenCommands.length,
    })
  }

  items.push(
    { key: 'action:about', kind: 'action', label: '关于 PetHub', icon: 'about', action: 'about' },
    { key: 'action:hide', kind: 'action', label: '收进托盘', icon: 'hide', action: 'hide' },
    {
      key: 'action:menuStyle',
      kind: 'action',
      label: style === 'wheel' ? '切换竖排' : '切换轮盘',
      icon: 'layout',
      action: 'menuStyle',
    },
    { key: 'action:quit', kind: 'action', label: '退出 PetHub', icon: 'quit', action: 'quit' },
  )

  return { items, visibleCommands, hiddenCommands }
}

export function filterWheelCommands(commands: MenuCommand[], query: string): MenuCommand[] {
  const keyword = query.trim().toLowerCase()
  if (keyword === '') return commands
  return commands.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(keyword) ||
      (cmd.group ?? '').toLowerCase().includes(keyword) ||
      cmd.pluginId.toLowerCase().includes(keyword) ||
      cmd.icon.toLowerCase().includes(keyword),
  )
}

/** 槽位角度：从正上方开始顺时针均匀分布 */
export function wheelSlotAngle(index: number, count: number): number {
  const total = Math.max(1, count)
  return -Math.PI / 2 + (2 * Math.PI * index) / total
}

export function wheelSlotPosition(
  index: number,
  count: number,
  center: WheelPoint,
  radius = WHEEL_RADIUS,
): WheelPoint {
  const angle = wheelSlotAngle(index, count)
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius,
  }
}

export function wheelSlotPositions(
  count: number,
  center: WheelPoint,
  radius = WHEEL_RADIUS,
): WheelPoint[] {
  const total = Math.max(0, count)
  return Array.from({ length: total }, (_, index) =>
    wheelSlotPosition(index, total, center, radius),
  )
}

/**
 * 极坐标命中：先按半径带和最近角度定位槽位，再用图标半径判定是否点中。
 * 返回槽位下标，未命中返回 null。
 */
export function hitTestWheel(
  point: WheelPoint,
  center: WheelPoint,
  count: number,
  radius = WHEEL_RADIUS,
  itemRadius = WHEEL_ITEM_RADIUS,
): number | null {
  if (count <= 0) return null
  const dx = point.x - center.x
  const dy = point.y - center.y
  const distance = Math.hypot(dx, dy)
  if (distance < radius - itemRadius || distance > radius + itemRadius) return null

  const step = (2 * Math.PI) / count
  const raw = Math.atan2(dy, dx) + Math.PI / 2
  const relative = ((raw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const nearest = Math.round(relative / step) % count
  const slot = wheelSlotPosition(nearest, count, center, radius)
  return Math.hypot(point.x - slot.x, point.y - slot.y) <= itemRadius ? nearest : null
}
