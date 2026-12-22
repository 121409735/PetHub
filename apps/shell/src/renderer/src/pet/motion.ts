import type { SmallActionKind } from './smallAction'

export interface MotionPose {
  tx: number
  ty: number
  sx: number
  sy: number
  rot: number
}

export const IDENTITY_POSE: MotionPose = { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0 }

export const ACTION_DURATION_MS: Record<SmallActionKind, number> = {
  stretch: 1500,
  lookAround: 1800,
  tidy: 1400,
}

export const DROP_REBOUND_MS = 260

const TAU = Math.PI * 2

function smoothstep(t: number): number {
  const p = Math.min(1, Math.max(0, t))
  return p * p * (3 - 2 * p)
}

// 0 → 1 升起，保持，再落回 0；关键姿态有停留，避免等速起伏
function windowPulse(p: number, rise = 0.28, holdEnd = 0.62): number {
  if (p <= 0 || p >= 1) return 0
  if (p < rise) return smoothstep(p / rise)
  if (p <= holdEnd) return 1
  return 1 - smoothstep((p - holdEnd) / (1 - holdEnd))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpPose(a: MotionPose, b: MotionPose, t: number): MotionPose {
  return {
    tx: lerp(a.tx, b.tx, t),
    ty: lerp(a.ty, b.ty, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
    rot: lerp(a.rot, b.rot, t),
  }
}

export function composePoses(...poses: MotionPose[]): MotionPose {
  return poses.reduce<MotionPose>(
    (acc, pose) => ({
      tx: acc.tx + pose.tx,
      ty: acc.ty + pose.ty,
      sx: acc.sx * pose.sx,
      sy: acc.sy * pose.sy,
      rot: acc.rot + pose.rot,
    }),
    { ...IDENTITY_POSE },
  )
}

interface BreathProfile {
  periodMs: number
  amp: number
  swayDeg: number
  swayPeriodMs: number
}

const BREATH_PROFILES: Record<string, BreathProfile> = {
  idle: { periodMs: 2600, amp: 0.016, swayDeg: 0.7, swayPeriodMs: 5200 },
  sleepy: { periodMs: 3800, amp: 0.026, swayDeg: 1.4, swayPeriodMs: 7600 },
  work: { periodMs: 2200, amp: 0.01, swayDeg: 0.4, swayPeriodMs: 4400 },
  lie: { periodMs: 3000, amp: 0.018, swayDeg: 0.3, swayPeriodMs: 6000 },
  drag: { periodMs: 1400, amp: 0.0, swayDeg: 3.0, swayPeriodMs: 720 },
  pet: { periodMs: 320, amp: 0.02, swayDeg: 2.0, swayPeriodMs: 640 },
  annoyed: { periodMs: 180, amp: 0.0, swayDeg: 1.6, swayPeriodMs: 150 },
  walk: { periodMs: 500, amp: 0.012, swayDeg: 1.2, swayPeriodMs: 1000 },
  eat: { periodMs: 900, amp: 0.014, swayDeg: 0.8, swayPeriodMs: 900 },
  drink: { periodMs: 1600, amp: 0.012, swayDeg: 0.8, swayPeriodMs: 1600 },
  cook: { periodMs: 1100, amp: 0.012, swayDeg: 1.0, swayPeriodMs: 1100 },
  read: { periodMs: 2800, amp: 0.014, swayDeg: 0.8, swayPeriodMs: 5600 },
  write: { periodMs: 1200, amp: 0.01, swayDeg: 0.6, swayPeriodMs: 1200 },
  listenMusic: { periodMs: 1200, amp: 0.012, swayDeg: 2.2, swayPeriodMs: 1200 },
  playGame: { periodMs: 1000, amp: 0.01, swayDeg: 0.8, swayPeriodMs: 1000 },
  think: { periodMs: 3000, amp: 0.014, swayDeg: 1.2, swayPeriodMs: 6000 },
  celebrate: { periodMs: 600, amp: 0.02, swayDeg: 2.0, swayPeriodMs: 600 },
  wave: { periodMs: 700, amp: 0.012, swayDeg: 2.4, swayPeriodMs: 700 },
  heart: { periodMs: 1100, amp: 0.016, swayDeg: 1.2, swayPeriodMs: 1100 },
  yawn: { periodMs: 2000, amp: 0.018, swayDeg: 0.8, swayPeriodMs: 2000 },
}

export function breathingPose(animation: string, nowMs: number): MotionPose {
  const profile = BREATH_PROFILES[animation]
  if (profile === undefined) return { ...IDENTITY_POSE }
  const breath = Math.sin((TAU * nowMs) / profile.periodMs)
  const sway = Math.sin((TAU * nowMs) / profile.swayPeriodMs)
  return {
    tx: 0,
    ty: 0,
    sx: 1 - profile.amp * 0.6 * breath,
    sy: 1 + profile.amp * breath,
    rot: profile.swayDeg * sway,
  }
}

export function smallActionPose(kind: SmallActionKind, elapsedMs: number): MotionPose {
  const duration = ACTION_DURATION_MS[kind]
  const p = Math.min(1, Math.max(0, elapsedMs / duration))
  if (p >= 1) return { ...IDENTITY_POSE }

  if (kind === 'stretch') {
    const anticipation = p < 0.18 ? Math.sin((p / 0.18) * Math.PI) * 0.35 : 0
    const pulse = p < 0.16 ? 0 : windowPulse((p - 0.16) / 0.84, 0.2, 0.5)
    return {
      tx: 0,
      ty: -3 * pulse + 1.5 * anticipation,
      sx: 1 - 0.05 * pulse + 0.02 * anticipation,
      sy: 1 + 0.09 * pulse - 0.035 * anticipation,
      rot: 0,
    }
  }

  if (kind === 'lookAround') {
    const left = p < 0.5
    const local = left ? p / 0.5 : (p - 0.5) / 0.5
    const amount = windowPulse(local, 0.16, 0.5)
    return {
      tx: 0,
      ty: -0.5 * amount,
      sx: 1,
      sy: 1,
      rot: (left ? -1.0 : 1.0) * amount,
    }
  }

  const first = p < 0.5
  const local = first ? p / 0.5 : (p - 0.5) / 0.5
  const pulse = windowPulse(local, 0.3, 0.45)
  return {
    tx: (first ? 1 : -1) * 1.2 * pulse,
    ty: 1.5 * pulse,
    sx: 1 + 0.03 * pulse,
    sy: 1 - 0.055 * pulse,
    rot: 0,
  }
}

export function dropReboundPose(elapsedMs: number): MotionPose {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return { ...IDENTITY_POSE }
  const e = Math.min(DROP_REBOUND_MS, elapsedMs)
  const squash: MotionPose = { tx: 0, ty: 2, sx: 1.07, sy: 0.86, rot: 0 }
  const overshoot: MotionPose = { tx: 0, ty: -1, sx: 0.98, sy: 1.05, rot: 0 }
  if (e < 90) return lerpPose({ ...IDENTITY_POSE }, squash, smoothstep(e / 90))
  if (e < 170) return lerpPose(squash, overshoot, smoothstep((e - 90) / 80))
  return lerpPose(overshoot, { ...IDENTITY_POSE }, smoothstep((e - 170) / (DROP_REBOUND_MS - 170)))
}

export interface MotionInput {
  animation: string
  nowMs: number
  action: { kind: SmallActionKind; startedAt: number } | null
  dropStartedAt: number | null
}

export function sampleMotion(input: MotionInput): MotionPose {
  const poses: MotionPose[] = [breathingPose(input.animation, input.nowMs)]
  if (input.action !== null) {
    poses.push(smallActionPose(input.action.kind, input.nowMs - input.action.startedAt))
  }
  if (input.dropStartedAt !== null) {
    poses.push(dropReboundPose(input.nowMs - input.dropStartedAt))
  }
  return composePoses(...poses)
}
