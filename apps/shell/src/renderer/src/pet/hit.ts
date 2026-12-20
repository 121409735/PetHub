export interface PixelBuffer {
  width: number
  height: number
  data: ArrayLike<number>
}

export const ALPHA_HIT_THRESHOLD = 24

export function isHitAtPixel(
  pixels: PixelBuffer,
  x: number,
  y: number,
  threshold = ALPHA_HIT_THRESHOLD,
): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false
  if (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height) return false
  const alpha = pixels.data[(y * pixels.width + x) * 4 + 3]
  return alpha !== undefined && alpha >= threshold
}
