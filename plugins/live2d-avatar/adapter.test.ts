import { afterEach, describe, expect, it, vi } from 'vitest'
import provider from './avatar'
import { createLive2DAdapter, type Live2DModelHandle, type Live2DRuntime } from './adapter'
import type { MotionActions } from './motion'

interface FakeModel extends Live2DModelHandle {
  motions: Array<{ group: string; loop: boolean; bounce?: boolean }>
  updates: number[]
  disposed: number
}

function fakeModel(options?: { hit?: boolean }): FakeModel {
  const model: FakeModel = {
    motions: [],
    updates: [],
    disposed: 0,
    setMotion(group, opts) {
      model.motions.push({ group, ...opts })
    },
    update(dtMs) {
      model.updates.push(dtMs)
    },
    hitTest() {
      return options?.hit ?? true
    },
    resize() {},
    dispose() {
      model.disposed += 1
    },
  }
  return model
}

const SAMPLE_ACTIONS: MotionActions = {
  idle: 'Idle',
  pet: 'TapBody',
  annoyed: 'FlickHead',
  sleepy: 'Sleepy',
  work: 'Working',
}

const SAMPLE_MANIFEST = {
  renderer: 'live2d',
  resources: { model: 'misaki/misaki.model3.json' },
  actions: SAMPLE_ACTIONS,
}

const fakeCanvas = {} as HTMLCanvasElement

const ctx = (overrides?: { baseUrl?: string | null; actions?: MotionActions }) => ({
  canvas: fakeCanvas,
  size: { width: 180, height: 220 },
  dpr: 2,
  manifest: { ...SAMPLE_MANIFEST, actions: overrides?.actions ?? SAMPLE_ACTIONS },
  baseUrl: overrides?.baseUrl === undefined ? 'pethub-avatar://packs/user/misaki/' : overrides.baseUrl,
})

const globals = globalThis as unknown as { __PET_LIVE2D_RUNTIME__?: Live2DRuntime }

afterEach(() => {
  delete globals.__PET_LIVE2D_RUNTIME__
})

describe('createLive2DAdapter', () => {
  it('pet 播一次性动作，超时后 idle 复位', () => {
    const model = fakeModel()
    const adapter = createLive2DAdapter(model, SAMPLE_ACTIONS)
    adapter.setAction('idle')
    adapter.setAction('pet')
    expect(model.motions).toEqual([
      { group: 'Idle', loop: true },
      { group: 'TapBody', loop: false },
    ])
    expect(adapter.currentMotion()).toEqual({ group: 'TapBody', loop: false })
  })

  it('未映射语义回 idle，循环语义缺失保持上一动作', () => {
    const model = fakeModel()
    const adapter = createLive2DAdapter(model, SAMPLE_ACTIONS)
    adapter.setAction('idle')
    adapter.setAction('stretch')
    adapter.setAction('drag')
    adapter.setAction('lie')
    expect(model.motions).toEqual([{ group: 'Idle', loop: true }])
  })

  it('dropBounce 透传给 model.setMotion', () => {
    const model = fakeModel()
    const adapter = createLive2DAdapter(model, SAMPLE_ACTIONS)
    adapter.setAction('pet', { dropBounce: true })
    expect(model.motions[0]).toEqual({ group: 'TapBody', loop: false, bounce: true })
  })

  it('tick 转发 dtMs 且返回空结果', () => {
    const model = fakeModel()
    const adapter = createLive2DAdapter(model, SAMPLE_ACTIONS)
    expect(adapter.tick(16)).toEqual({})
    expect(adapter.tick(8)).toEqual({})
    expect(model.updates).toEqual([16, 8])
  })

  it('hitTest 走 SDK 句柄', () => {
    const hit = createLive2DAdapter(fakeModel({ hit: true }), SAMPLE_ACTIONS)
    const miss = createLive2DAdapter(fakeModel({ hit: false }), SAMPLE_ACTIONS)
    expect(hit.hitTest(10, 20)).toBe(true)
    expect(miss.hitTest(10, 20)).toBe(false)
  })

  it('dispose 幂等，卸载后不再驱动模型', () => {
    const model = fakeModel()
    const adapter = createLive2DAdapter(model, SAMPLE_ACTIONS)
    adapter.setAction('idle')
    adapter.resize({ width: 200, height: 240 }, 1)
    adapter.dispose()
    adapter.dispose()
    adapter.setAction('pet')
    adapter.tick(16)
    expect(model.disposed).toBe(1)
    expect(adapter.hitTest(0, 0)).toBe(false)
    expect(model.motions).toHaveLength(1)
    expect(model.updates).toEqual([])
  })
})

describe('live2d provider', () => {
  it('加载示例包并映射动作', async () => {
    const model = fakeModel()
    const create = vi.fn(async (_opts: unknown) => model)
    globals.__PET_LIVE2D_RUNTIME__ = { create }
    const adapter = await provider.mount(ctx())
    expect(create).toHaveBeenCalledWith({
      canvas: fakeCanvas,
      modelUrl: 'pethub-avatar://packs/user/misaki/misaki/misaki.model3.json',
      width: 180,
      height: 220,
      dpr: 2,
    })
    adapter.setAction('idle')
    adapter.setAction('work')
    expect(model.motions.map((m) => m.group)).toEqual(['Idle', 'Working'])
    adapter.dispose()
    expect(model.disposed).toBe(1)
  })

  it('无运行时 hook 时明确报错', async () => {
    await expect(provider.mount(ctx())).rejects.toThrow('未加载 Live2D 运行时')
  })

  it('坏模型（create 失败）向上抛出让宿主回退', async () => {
    globals.__PET_LIVE2D_RUNTIME__ = {
      create: vi.fn(async () => {
        throw new Error('moc3 解析失败')
      }),
    }
    await expect(provider.mount(ctx())).rejects.toThrow('moc3 解析失败')
  })

  it('缺少 resources.model 直接报错', async () => {
    globals.__PET_LIVE2D_RUNTIME__ = { create: vi.fn() }
    await expect(
      provider.mount({
        ...ctx(),
        manifest: { renderer: 'live2d', resources: {}, actions: SAMPLE_ACTIONS },
      }),
    ).rejects.toThrow('resources.model')
  })
})