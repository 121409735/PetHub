import { describe, expect, it } from 'vitest'
import { resolveModelUrl, resolveMotion, type MotionActions } from './motion'

const SAMPLE_ACTIONS: MotionActions = {
  idle: 'Idle',
  pet: 'TapBody',
  annoyed: 'FlickHead',
  sleepy: 'Sleepy',
  work: 'Working',
}

describe('resolveMotion', () => {
  it('示例包已映射语义切到对应 motion group', () => {
    expect(resolveMotion('idle', SAMPLE_ACTIONS, null)).toEqual({
      type: 'switch',
      group: 'Idle',
      loop: true,
    })
    expect(resolveMotion('pet', SAMPLE_ACTIONS, 'Idle')).toEqual({
      type: 'switch',
      group: 'TapBody',
      loop: false,
    })
    expect(resolveMotion('annoyed', SAMPLE_ACTIONS, 'Idle')).toEqual({
      type: 'switch',
      group: 'FlickHead',
      loop: false,
    })
    expect(resolveMotion('sleepy', SAMPLE_ACTIONS, 'Idle')).toEqual({
      type: 'switch',
      group: 'Sleepy',
      loop: false,
    })
  })

  it('循环语义 drag/work/lie/walk 映射时标记 loop', () => {
    const actions: MotionActions = {
      ...SAMPLE_ACTIONS,
      drag: 'Drag',
      lie: 'Lie',
      walk: 'Walk',
      listenMusic: 'Music',
      celebrate: 'Cheer',
    }
    expect(resolveMotion('work', actions, 'Idle')).toEqual({
      type: 'switch',
      group: 'Working',
      loop: true,
    })
    expect(resolveMotion('drag', actions, 'Idle')).toEqual({
      type: 'switch',
      group: 'Drag',
      loop: true,
    })
    expect(resolveMotion('lie', actions, 'Idle')).toEqual({
      type: 'switch',
      group: 'Lie',
      loop: true,
    })
    expect(resolveMotion('walk', actions, 'Idle')).toEqual({
      type: 'switch',
      group: 'Walk',
      loop: true,
    })
    expect(resolveMotion('listenMusic', actions, 'Idle')).toEqual({
      type: 'switch',
      group: 'Music',
      loop: true,
    })
    expect(resolveMotion('celebrate', actions, 'Idle')).toEqual({
      type: 'switch',
      group: 'Cheer',
      loop: false,
    })
  })

  it('未映射的非循环语义回 idle', () => {
    expect(resolveMotion('stretch', SAMPLE_ACTIONS, 'TapBody')).toEqual({
      type: 'switch',
      group: 'Idle',
      loop: true,
    })
    expect(resolveMotion('lookAround', SAMPLE_ACTIONS, 'TapBody')).toEqual({
      type: 'switch',
      group: 'Idle',
      loop: true,
    })
  })

  it('未映射的循环语义保持上一动作', () => {
    expect(resolveMotion('drag', SAMPLE_ACTIONS, 'TapBody')).toEqual({ type: 'keep' })
    expect(resolveMotion('lie', SAMPLE_ACTIONS, 'Idle')).toEqual({ type: 'keep' })
    expect(resolveMotion('walk', SAMPLE_ACTIONS, 'Idle')).toEqual({ type: 'keep' })
    expect(resolveMotion('listenMusic', SAMPLE_ACTIONS, 'Idle')).toEqual({ type: 'keep' })
  })

  it('已经在 idle 且语义未映射时不重复切换', () => {
    expect(resolveMotion('tidy', SAMPLE_ACTIONS, 'Idle')).toEqual({ type: 'keep' })
  })

  it('idle 缺失时保持不动', () => {
    expect(resolveMotion('idle', { pet: 'TapBody' }, null)).toEqual({ type: 'keep' })
    expect(resolveMotion('stretch', { pet: 'TapBody' }, 'TapBody')).toEqual({ type: 'keep' })
  })

  it('空字符串映射视为缺失', () => {
    expect(resolveMotion('pet', { idle: 'Idle', pet: '' }, 'TapBody')).toEqual({
      type: 'switch',
      group: 'Idle',
      loop: true,
    })
  })
})

describe('resolveModelUrl', () => {
  it('相对 baseUrl 解析 model3.json', () => {
    expect(
      resolveModelUrl({ model: 'misaki/misaki.model3.json' }, 'pethub-avatar://packs/user/misaki/'),
    ).toBe('pethub-avatar://packs/user/misaki/misaki/misaki.model3.json')
  })

  it('缺少 resources.model 报错', () => {
    expect(() => resolveModelUrl({}, 'pethub-avatar://packs/user/misaki/')).toThrow(
      'resources.model',
    )
  })

  it('缺少 baseUrl 报错', () => {
    expect(() => resolveModelUrl({ model: 'misaki.model3.json' }, null)).toThrow('资源基地址')
  })
})
