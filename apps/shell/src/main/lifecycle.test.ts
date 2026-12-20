import { describe, expect, it } from 'vitest'
import { createCleanupRegistry, reduceVisibility, shouldQuitOnWindowAllClosed } from './lifecycle'

describe('隐藏 / 唤回状态迁移', () => {
  it('可见时隐藏进托盘，隐藏时唤回可见', () => {
    expect(reduceVisibility('visible', 'hide')).toBe('hidden')
    expect(reduceVisibility('hidden', 'show')).toBe('visible')
  })

  it('重复隐藏/唤回保持幂等', () => {
    expect(reduceVisibility('hidden', 'hide')).toBe('hidden')
    expect(reduceVisibility('visible', 'show')).toBe('visible')
  })

  it('托盘点击只在隐藏时唤回，可见时保持可见', () => {
    expect(reduceVisibility('hidden', 'tray-click')).toBe('visible')
    expect(reduceVisibility('visible', 'tray-click')).toBe('visible')
  })
})

describe('窗口全部关闭时是否退出', () => {
  it('隐藏到托盘导致窗口销毁时不退出', () => {
    expect(
      shouldQuitOnWindowAllClosed({ hiddenToTray: true, isQuitting: false, platform: 'win32' }),
    ).toBe(false)
  })

  it('正常关闭（未隐藏）时退出', () => {
    expect(
      shouldQuitOnWindowAllClosed({ hiddenToTray: false, isQuitting: false, platform: 'win32' }),
    ).toBe(true)
  })

  it('显式退出时即便处于隐藏状态也退出', () => {
    expect(
      shouldQuitOnWindowAllClosed({ hiddenToTray: true, isQuitting: true, platform: 'win32' }),
    ).toBe(true)
  })

  it('macOS 不因窗口关闭而退出', () => {
    expect(
      shouldQuitOnWindowAllClosed({ hiddenToTray: false, isQuitting: false, platform: 'darwin' }),
    ).toBe(false)
  })
})

describe('退出清理注册表', () => {
  it('runAll 依次执行全部清理且只执行一次', () => {
    const registry = createCleanupRegistry()
    const calls: string[] = []
    registry.add(() => calls.push('tray'))
    registry.add(() => calls.push('timers'))
    expect(registry.size()).toBe(2)

    registry.runAll()
    registry.runAll()
    expect(calls).toEqual(['tray', 'timers'])
    expect(registry.size()).toBe(0)
  })

  it('单个清理抛错不影响后续清理', () => {
    const registry = createCleanupRegistry()
    const calls: string[] = []
    registry.add(() => {
      throw new Error('boom')
    })
    registry.add(() => calls.push('after'))
    registry.runAll()
    expect(calls).toEqual(['after'])
  })

  it('已执行后不再接受新清理任务', () => {
    const registry = createCleanupRegistry()
    registry.runAll()
    registry.add(() => {
      throw new Error('should not run')
    })
    expect(registry.size()).toBe(0)
  })
})
