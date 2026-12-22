import { describe, expect, it } from 'vitest'
import {
  ACTION_DURATION_MS,
  DROP_REBOUND_MS,
  IDENTITY_POSE,
  breathingPose,
  composePoses,
  dropReboundPose,
  sampleMotion,
  smallActionPose,
} from './motion'

describe('运行时生活微动效', () => {
  it('待机呼吸以 2600ms 为周期，站直时回到中立姿态', () => {
    expect(breathingPose('idle', 0)).toEqual(IDENTITY_POSE)
    const peak = breathingPose('idle', 650)
    expect(peak.sy).toBeGreaterThan(1.01)
    expect(peak.sx).toBeLessThan(1)
    const trough = breathingPose('idle', 1950)
    expect(trough.sy).toBeLessThan(0.99)
    expect(trough.sx).toBeGreaterThan(1)
  })

  it('犯困呼吸更慢更深，工作态更轻，未知动画不加运动', () => {
    const sleepy = breathingPose('sleepy', 950)
    const work = breathingPose('work', 550)
    expect(sleepy.sy).toBeGreaterThan(work.sy)
    expect(breathingPose('stretch', 700)).toEqual(IDENTITY_POSE)
  })

  it('摸头有开心晃动，不耐烦有快速抖动', () => {
    const happy = breathingPose('pet', 80)
    expect(happy.sy).toBeGreaterThan(1.01)
    const shakeA = breathingPose('annoyed', 40)
    const shakeB = breathingPose('annoyed', 115)
    expect(Math.sign(shakeA.rot)).toBe(-Math.sign(shakeB.rot))
    expect(Math.abs(shakeA.rot)).toBeGreaterThan(1)
  })

  it('新增日常动作都配置了微动效，不会僵在原地', () => {
    const daily = [
      'eat',
      'drink',
      'cook',
      'read',
      'write',
      'listenMusic',
      'playGame',
      'think',
      'celebrate',
      'wave',
      'heart',
      'yawn',
    ]
    for (const action of daily) {
      expect(breathingPose(action, 100)).not.toEqual(IDENTITY_POSE)
    }
  })

  it('伸懒腰：缩身预备 → 拉伸停留 → 回位', () => {
    const duration = ACTION_DURATION_MS.stretch
    expect(smallActionPose('stretch', 0).sy).toBeCloseTo(1, 5)
    const pre = smallActionPose('stretch', duration * 0.09)
    expect(pre.sy).toBeLessThan(0.995)
    const mid = smallActionPose('stretch', duration * 0.5)
    expect(mid.sy).toBeGreaterThan(1.08)
    expect(mid.sx).toBeLessThan(0.96)
    expect(mid.ty).toBeLessThan(-2)
    expect(smallActionPose('stretch', duration).sy).toBeCloseTo(1, 5)
  })

  it('东张西望：先向左看再向右看', () => {
    const duration = ACTION_DURATION_MS.lookAround
    expect(smallActionPose('lookAround', duration * 0.25).rot).toBeLessThan(-0.8)
    expect(smallActionPose('lookAround', duration * 0.75).rot).toBeGreaterThan(0.8)
    expect(smallActionPose('lookAround', duration).rot).toBeCloseTo(0, 5)
  })

  it('理裙摆：两次压扁起伏', () => {
    const duration = ACTION_DURATION_MS.tidy
    const first = smallActionPose('tidy', duration * 0.2)
    const second = smallActionPose('tidy', duration * 0.7)
    expect(first.sy).toBeLessThan(0.97)
    expect(second.sy).toBeLessThan(0.97)
    expect(first.sx).toBeGreaterThan(1.01)
  })

  it('松手落地位：先压扁再回弹，260ms 内归位', () => {
    const squash = dropReboundPose(90)
    expect(squash.sy).toBeLessThan(0.9)
    expect(squash.sx).toBeGreaterThan(1.05)
    const spring = dropReboundPose(130)
    expect(spring.sy).toBeGreaterThan(0.95)
    expect(dropReboundPose(DROP_REBOUND_MS)).toEqual(IDENTITY_POSE)
    expect(dropReboundPose(9999)).toEqual(IDENTITY_POSE)
  })

  it('组合动作叠加平移/旋转，缩放相乘', () => {
    const pose = composePoses(
      { tx: 1, ty: 2, sx: 1.1, sy: 0.9, rot: 2 },
      { tx: -3, ty: 1, sx: 1.2, sy: 1.1, rot: -0.5 },
    )
    expect(pose.tx).toBeCloseTo(-2, 5)
    expect(pose.ty).toBeCloseTo(3, 5)
    expect(pose.sx).toBeCloseTo(1.32, 5)
    expect(pose.sy).toBeCloseTo(0.99, 5)
    expect(pose.rot).toBeCloseTo(1.5, 5)
  })

  it('sampleMotion 合并呼吸、小动作与落地回弹', () => {
    const idle = sampleMotion({
      animation: 'idle',
      nowMs: 0,
      action: null,
      dropStartedAt: null,
    })
    expect(idle).toEqual(IDENTITY_POSE)
    const acted = sampleMotion({
      animation: 'idle',
      nowMs: 500,
      action: { kind: 'stretch', startedAt: 200 },
      dropStartedAt: null,
    })
    expect(acted.sy).toBeGreaterThan(1.02)
    const dropped = sampleMotion({
      animation: 'idle',
      nowMs: 300,
      action: null,
      dropStartedAt: 250,
    })
    expect(dropped.sy).toBeLessThan(0.99)
  })
})
