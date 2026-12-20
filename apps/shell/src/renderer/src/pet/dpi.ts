export interface PixelPoint {
  x: number
  y: number
}

export function canvasBackingSize(logicalSize: number, dpr: number): number {
  const scale = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  return Math.max(1, Math.round(logicalSize * scale))
}

export function clientToBackingPixel(
  localX: number,
  localY: number,
  logicalSize: number,
  backingSize: number,
): PixelPoint | null {
  if (localX < 0 || localY < 0 || localX >= logicalSize || localY >= logicalSize) return null
  const x = Math.min(backingSize - 1, Math.floor((localX / logicalSize) * backingSize))
  const y = Math.min(backingSize - 1, Math.floor((localY / logicalSize) * backingSize))
  return { x, y }
}
