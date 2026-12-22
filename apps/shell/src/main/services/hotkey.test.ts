import { describe, expect, it } from 'vitest'
import { createHotkeyService } from './hotkey'

function setup(registerResult: boolean | (() => boolean) = true) {
  const registrations = new Map<string, () => void>()
  const unregistered: string[] = []
  const service = createHotkeyService({
    register: (accelerator, handler) => {
      const ok = typeof registerResult === 'function' ? registerResult() : registerResult
      if (ok) registrations.set(accelerator, handler)
      return ok
    },
    unregister: (accelerator) => {
      registrations.delete(accelerator)
      unregistered.push(accelerator)
    },
  })
  return { service, registrations, unregistered }
}

describe('createHotkeyService', () => {
  it('注册成功后返回可重复调用的注销函数', () => {
    const { service, registrations, unregistered } = setup()
    let pressed = 0
    const dispose = service.register('alpha', 'Alt+1', () => {
      pressed += 1
    })
    expect(registrations.get('Alt+1')).toBeTypeOf('function')
    registrations.get('Alt+1')?.()
    expect(pressed).toBe(1)

    dispose()
    dispose()
    expect(unregistered).toEqual(['Alt+1'])
    expect(registrations.has('Alt+1')).toBe(false)
  })

  it('同一快捷键被其他插件占用时明确报错，不覆盖', () => {
    const { service } = setup()
    service.register('alpha', 'Alt+1', () => {})
    expect(() => service.register('beta', 'Alt+1', () => {})).toThrow('已被插件「alpha」占用')
  })

  it('系统里已被其他软件占用时（register 返回 false）抛出冲突错误', () => {
    const { service } = setup(false)
    expect(() => service.register('alpha', 'Ctrl+Shift+V', () => {})).toThrow(
      '可能已被其他软件占用',
    )
  })

  it('register 抛异常时包装成可读错误', () => {
    const service = createHotkeyService({
      register: () => {
        throw new Error('bad accelerator')
      },
      unregister: () => {},
    })
    expect(() => service.register('alpha', '???', () => {})).toThrow(
      '快捷键「???」注册失败：bad accelerator',
    )
  })

  it('参数非法时拒绝注册', () => {
    const { service } = setup()
    expect(() => service.register('alpha', '  ', () => {})).toThrow('需要非空快捷键')
    expect(() => service.register('alpha', 'Alt+1', null as unknown as () => void)).toThrow(
      '需要处理函数',
    )
  })

  it('dispose 注销全部快捷键，释放后同键可被重新注册', () => {
    const { service } = setup()
    service.register('alpha', 'Alt+1', () => {})
    service.register('beta', 'Alt+2', () => {})
    service.dispose()
    expect(() => service.register('gamma', 'Alt+1', () => {})).not.toThrow()
  })
})
