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

export function placeBottomRight(workArea: WorkArea, size: WindowSize): { x: number; y: number } {
  return {
    x: workArea.x + workArea.width - size.width,
    y: workArea.y + workArea.height - size.height,
  }
}
