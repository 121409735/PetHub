import type { Point, Size } from '../shared/ipc'
import type { WorkArea } from './placement'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface OverlayLayoutResult {
  windowRect: Rect
  petOffset: Point
  overlayOffset: Point
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  const right = Math.max(a.x + a.width, b.x + b.width)
  const bottom = Math.max(a.y + a.height, b.y + b.height)
  return { x, y, width: right - x, height: bottom - y }
}

function finish(petRect: Rect, overlayRect: Rect): OverlayLayoutResult {
  const windowRect = unionRect(petRect, overlayRect)
  return {
    windowRect,
    petOffset: { x: petRect.x - windowRect.x, y: petRect.y - windowRect.y },
    overlayOffset: { x: overlayRect.x - windowRect.x, y: overlayRect.y - windowRect.y },
  }
}

export function layoutBubble(
  petRect: Rect,
  bubbleSize: Size,
  workArea: WorkArea,
  gap = 4,
): OverlayLayoutResult {
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - bubbleSize.width)
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - bubbleSize.height)
  const x = clamp(petRect.x + (petRect.width - bubbleSize.width) / 2, workArea.x, maxX)
  let y = petRect.y - gap - bubbleSize.height
  if (y < workArea.y) y = petRect.y + petRect.height + gap
  y = clamp(y, workArea.y, maxY)
  return finish(petRect, { x, y, width: bubbleSize.width, height: bubbleSize.height })
}

export function layoutContextMenu(
  petRect: Rect,
  menuSize: Size,
  workArea: WorkArea,
  gap = 8,
): OverlayLayoutResult {
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - menuSize.width)
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - menuSize.height)
  let x = petRect.x + petRect.width + gap
  if (x > maxX) x = petRect.x - gap - menuSize.width
  x = clamp(x, workArea.x, maxX)
  const y = clamp(petRect.y, workArea.y, maxY)
  return finish(petRect, { x, y, width: menuSize.width, height: menuSize.height })
}

export function layoutWheel(
  petRect: Rect,
  wheelSize: Size,
  workArea: WorkArea,
): OverlayLayoutResult {
  const halfW = wheelSize.width / 2
  const halfH = wheelSize.height / 2
  const petCenterX = petRect.x + petRect.width / 2
  const petCenterY = petRect.y + petRect.height / 2
  const minX = workArea.x + halfW
  const maxX = workArea.x + workArea.width - halfW
  const minY = workArea.y + halfH
  const maxY = workArea.y + workArea.height - halfH
  const centerX = maxX < minX ? workArea.x + workArea.width / 2 : clamp(petCenterX, minX, maxX)
  const centerY = maxY < minY ? workArea.y + workArea.height / 2 : clamp(petCenterY, minY, maxY)
  const x = centerX - halfW
  const y = centerY - halfH
  return finish(petRect, { x, y, width: wheelSize.width, height: wheelSize.height })
}
