export interface WalkPoint {
  x: number
  y: number
}

export const WALK_MIN_MS = 280
export const WALK_MAX_MS = 900
export const WALK_SPEED_PX_PER_S = 720

function distanceBetween(from: WalkPoint, to: WalkPoint): number {
  return Math.hypot(to.x - from.x, to.y - from.y)
}

/** 宠物走到目标位置所需时长：按距离/速度估算并夹在 [WALK_MIN_MS, WALK_MAX_MS]，原地不动返回 0 */
export function walkDurationMs(from: WalkPoint, to: WalkPoint): number {
  const distance = distanceBetween(from, to)
  if (distance < 1) return 0
  const raw = (distance / WALK_SPEED_PX_PER_S) * 1000
  return Math.round(Math.min(WALK_MAX_MS, Math.max(WALK_MIN_MS, raw)))
}

function smoothstep(t: number): number {
  const p = Math.min(1, Math.max(0, t))
  return p * p * (3 - 2 * p)
}

/** 按 0..1 进度取路径点，端点精确落在起终点 */
export function walkPositionAt(from: WalkPoint, to: WalkPoint, progress: number): WalkPoint {
  if (!Number.isFinite(progress) || progress <= 0) {
    return { x: Math.round(from.x), y: Math.round(from.y) }
  }
  if (progress >= 1) return { x: Math.round(to.x), y: Math.round(to.y) }
  const t = smoothstep(progress)
  return {
    x: Math.round(from.x + (to.x - from.x) * t),
    y: Math.round(from.y + (to.y - from.y) * t),
  }
}
