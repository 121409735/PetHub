import type { Point } from '../shared/ipc'

export interface WorkArea {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowSize {
  width: number
  height: number
}

export function placeBottomRight(workArea: WorkArea, size: WindowSize): Point {
  return {
    x: workArea.x + workArea.width - size.width,
    y: workArea.y + workArea.height - size.height,
  }
}

export function clampToWorkArea(pos: Point, workArea: WorkArea, size: WindowSize): Point {
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - size.width)
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - size.height)
  return {
    x: Math.min(maxX, Math.max(workArea.x, pos.x)),
    y: Math.min(maxY, Math.max(workArea.y, pos.y)),
  }
}

function containsPoint(workArea: WorkArea, point: Point): boolean {
  return (
    point.x >= workArea.x &&
    point.y >= workArea.y &&
    point.x < workArea.x + workArea.width &&
    point.y < workArea.y + workArea.height
  )
}

function distanceSquaredToWorkArea(point: Point, workArea: WorkArea): number {
  const dx = Math.max(workArea.x - point.x, 0, point.x - (workArea.x + workArea.width))
  const dy = Math.max(workArea.y - point.y, 0, point.y - (workArea.y + workArea.height))
  return dx * dx + dy * dy
}

export function workAreaAt(
  point: Point,
  primaryWorkArea: WorkArea,
  allWorkAreas: WorkArea[],
): WorkArea {
  const areas = allWorkAreas.length > 0 ? allWorkAreas : [primaryWorkArea]
  const containing = areas.find((workArea) => containsPoint(workArea, point))
  if (containing) return containing
  let best = areas[0]
  let bestDistance = distanceSquaredToWorkArea(point, best)
  for (const area of areas.slice(1)) {
    const distance = distanceSquaredToWorkArea(point, area)
    if (distance < bestDistance) {
      best = area
      bestDistance = distance
    }
  }
  return best
}

export function resolvePetPosition(
  saved: Point | null | undefined,
  primaryWorkArea: WorkArea,
  allWorkAreas: WorkArea[],
  size: WindowSize,
): Point {
  if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) {
    return placeBottomRight(primaryWorkArea, size)
  }
  const target = workAreaAt(saved, primaryWorkArea, allWorkAreas)
  return clampToWorkArea(saved, target, size)
}
