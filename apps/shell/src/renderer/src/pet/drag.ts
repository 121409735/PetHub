import type { Point } from '../../../shared/ipc'

export const DRAG_THRESHOLD_PX = 4

export function isDragStart(origin: Point, current: Point, threshold = DRAG_THRESHOLD_PX): boolean {
  const dx = current.x - origin.x
  const dy = current.y - origin.y
  return dx * dx + dy * dy >= threshold * threshold
}
