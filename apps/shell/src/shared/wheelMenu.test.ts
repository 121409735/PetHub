import { describe, expect, it } from 'vitest'
import type { MenuCommand } from './ipc'
import {
  WHEEL_FIXED_ACTIONS,
  WHEEL_ITEM_RADIUS,
  WHEEL_MAX_ITEMS,
  WHEEL_RADIUS,
  filterWheelCommands,
  hitTestWheel,
  planWheelMenu,
  wheelSlotPositions,
} from './wheelMenu'

function makeCommands(count: number): MenuCommand[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `plugin:${index}`,
    pluginId: `plugin-${index}`,
    label: `命令 ${index}`,
    icon: 'star',
    group: index % 2 === 0 ? '工作' : '生活',
  }))
}

describe('planWheelMenu 容量与收纳', () => {
  it('8 条命令以内全部上环，固定动作恒为 4 格', () => {
    const plan = planWheelMenu(makeCommands(8))
    expect(plan.items).toHaveLength(12)
    expect(plan.hiddenCommands).toEqual([])
    expect(plan.items.some((item) => item.kind === 'overflow')).toBe(false)
    expect(plan.items.filter((item) => item.kind === 'action')).toHaveLength(WHEEL_FIXED_ACTIONS)
  })

  it('超过容量时保留 1 格「更多」，其余命令进入收纳列表', () => {
    const plan = planWheelMenu(makeCommands(10))
    expect(plan.items).toHaveLength(WHEEL_MAX_ITEMS)
    expect(plan.visibleCommands).toHaveLength(7)
    expect(plan.hiddenCommands).toHaveLength(3)
    const overflow = plan.items.find((item) => item.kind === 'overflow')
    expect(overflow?.label).toBe('更多（3）')
    expect(overflow?.hiddenCount).toBe(3)
  })

  it('空命令时仍有固定动作，且菜单样式项标签随当前样式切换', () => {
    const wheel = planWheelMenu([], 'wheel')
    expect(wheel.items).toHaveLength(WHEEL_FIXED_ACTIONS)
    expect(wheel.items.find((item) => item.action === 'menuStyle')?.label).toBe('切换竖排')
    const vertical = planWheelMenu([], 'vertical')
    expect(vertical.items.find((item) => item.action === 'menuStyle')?.label).toBe('切换轮盘')
  })

  it('所有槽位 key 唯一且动作完整', () => {
    const plan = planWheelMenu(makeCommands(30))
    expect(new Set(plan.items.map((item) => item.key)).size).toBe(plan.items.length)
    const actions = plan.items
      .filter((item) => item.kind === 'action')
      .map((item) => item.action)
    expect(actions).toEqual(['about', 'hide', 'menuStyle', 'quit'])
  })
})

describe('filterWheelCommands 搜索过滤', () => {
  const commands = makeCommands(5)

  it('空查询返回全部命令', () => {
    expect(filterWheelCommands(commands, '')).toEqual(commands)
    expect(filterWheelCommands(commands, '   ')).toEqual(commands)
  })

  it('按标签、分组、插件 id 与图标过滤且忽略大小写', () => {
    expect(filterWheelCommands(commands, '命令 3').map((cmd) => cmd.id)).toEqual(['plugin:3'])
    expect(filterWheelCommands(commands, '工作').map((cmd) => cmd.id)).toEqual([
      'plugin:0',
      'plugin:2',
      'plugin:4',
    ])
    expect(filterWheelCommands(commands, 'PLUGIN-1').map((cmd) => cmd.id)).toEqual(['plugin:1'])
    expect(filterWheelCommands(commands, 'STAR')).toHaveLength(5)
  })

  it('无匹配时返回空数组', () => {
    expect(filterWheelCommands(commands, '不存在')).toEqual([])
  })
})

describe('轮盘极坐标布局与命中', () => {
  const center = { x: 180, y: 180 }

  it('槽位从正上方开始顺时针均匀分布', () => {
    const positions = wheelSlotPositions(4, center)
    expect(positions[0].x).toBeCloseTo(180, 5)
    expect(positions[0].y).toBeCloseTo(180 - WHEEL_RADIUS, 5)
    expect(positions[1].x).toBeCloseTo(180 + WHEEL_RADIUS, 5)
    expect(positions[1].y).toBeCloseTo(180, 5)
    expect(positions[2].x).toBeCloseTo(180, 5)
    expect(positions[2].y).toBeCloseTo(180 + WHEEL_RADIUS, 5)
    expect(positions[3].x).toBeCloseTo(180 - WHEEL_RADIUS, 5)
    expect(positions[3].y).toBeCloseTo(180, 5)
  })

  it('落在槽位图标半径内时命中对应下标', () => {
    const count = 12
    const positions = wheelSlotPositions(count, center)
    positions.forEach((position, index) => {
      expect(hitTestWheel(position, center, count)).toBe(index)
      expect(hitTestWheel({ x: position.x + 4, y: position.y - 3 }, center, count)).toBe(index)
    })
  })

  it('圆心、环外与相邻槽位之间不命中', () => {
    const count = 12
    expect(hitTestWheel(center, center, count)).toBeNull()
    expect(hitTestWheel({ x: center.x, y: center.y + WHEEL_RADIUS + WHEEL_ITEM_RADIUS + 5 }, center, count)).toBeNull()
    expect(hitTestWheel({ x: 0, y: 0 }, center, count)).toBeNull()
    const first = wheelSlotPositions(count, center)[0]
    const second = wheelSlotPositions(count, center)[1]
    const mid = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
    expect(hitTestWheel(mid, center, count)).toBeNull()
  })

  it('槽位数为 0 时永不命中，槽位数为 1 时正上方命中', () => {
    expect(hitTestWheel({ x: 180, y: 52 }, center, 0)).toBeNull()
    expect(hitTestWheel({ x: 180, y: 180 - WHEEL_RADIUS }, center, 1)).toBe(0)
  })

  it('边缘距离阈值严格按图标半径判定', () => {
    const top = { x: 180, y: 180 - WHEEL_RADIUS }
    expect(hitTestWheel({ x: top.x, y: top.y - WHEEL_ITEM_RADIUS }, center, 4)).toBe(0)
    expect(hitTestWheel({ x: top.x, y: top.y - WHEEL_ITEM_RADIUS - 1 }, center, 4)).toBeNull()
  })
})
