import { describe, expect, it } from 'vitest'
import { advancePlayback, animationDurationMs, frameDurations, startPlayback } from './playback'
import type { AtlasAnimation } from './atlas'

const loopAnim: AtlasAnimation = { fps: 4, loop: true, frames: [10, 11, 12, 13] }
const onceAnim: AtlasAnimation = { fps: 4, loop: false, frames: [20, 21, 22] }

describe('帧时钟 playback', () => {
  it('循环动画按 fps 取帧并回绕', () => {
    let pb = startPlayback('idle')
    const s0 = advancePlayback(pb, loopAnim, 0)
    expect(s0.frameSlot).toBe(10)
    expect(s0.justFinished).toBe(false)
    pb = s0.playback

    const slots: number[] = []
    for (let i = 0; i < 5; i++) {
      const step = advancePlayback(pb, loopAnim, 250)
      slots.push(step.frameSlot)
      pb = step.playback
      expect(step.justFinished).toBe(false)
      expect(step.playback.finished).toBe(false)
    }
    expect(slots).toEqual([11, 12, 13, 10, 11])
  })

  it('非循环动画播完停在最后一帧，仅在跨过终点那一步报 justFinished', () => {
    let pb = startPlayback('smallAction')
    const slots: number[] = []
    let finishedAt = -1
    const dts = [0, 250, 250, 250, 100, 100]
    dts.forEach((dt, i) => {
      const step = advancePlayback(pb, onceAnim, dt)
      pb = step.playback
      slots.push(step.frameSlot)
      if (step.justFinished) finishedAt = i
    })
    expect(slots).toEqual([20, 21, 22, 22, 22, 22])
    expect(finishedAt).toBe(3)
    expect(pb.finished).toBe(true)
  })

  it('不按时间戳跳帧：只依赖累计 dt，非法 dt 视为 0', () => {
    let pb = startPlayback('idle')
    pb = advancePlayback(pb, loopAnim, -100).playback
    expect(pb.elapsedMs).toBe(0)
    pb = advancePlayback(pb, loopAnim, Number.NaN).playback
    expect(pb.elapsedMs).toBe(0)
    const step = advancePlayback(pb, loopAnim, 500)
    expect(step.frameSlot).toBe(12)
  })

  it('weights 拉伸关键帧停留：总时长不变、按权重分配每帧时长', () => {
    const weighted: AtlasAnimation = {
      fps: 4,
      loop: false,
      frames: [0, 1],
      weights: [1, 3],
    }
    expect(frameDurations(weighted)).toEqual([125, 375])
    expect(animationDurationMs(weighted)).toBe(500)
    const at = (ms: number) => advancePlayback(startPlayback('pet'), weighted, ms).frameSlot
    expect(at(100)).toBe(0)
    expect(at(125)).toBe(1)
    expect(at(499)).toBe(1)
  })

  it('带 weights 的循环动画按总时长回绕', () => {
    const weighted: AtlasAnimation = {
      fps: 2,
      loop: true,
      frames: [0, 1],
      weights: [1, 1],
    }
    let pb = startPlayback('idle')
    const slots: number[] = []
    for (let i = 0; i < 6; i++) {
      const step = advancePlayback(pb, weighted, 250)
      slots.push(step.frameSlot)
      pb = step.playback
    }
    expect(slots).toEqual([0, 1, 1, 0, 0, 1])
    expect(pb.elapsedMs).toBeCloseTo(500, 5)
  })
})
