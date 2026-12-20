import { describe, expect, it } from 'vitest'
import { advancePlayback, startPlayback } from './playback'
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
})
