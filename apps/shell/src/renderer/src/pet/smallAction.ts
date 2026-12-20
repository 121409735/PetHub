export interface SmallActionRange {
  minMs: number
  maxMs: number
}

export const DEFAULT_SMALL_ACTION_RANGE: SmallActionRange = { minMs: 8000, maxMs: 20000 }

export function nextSmallActionDelay(
  random: () => number,
  range: SmallActionRange = DEFAULT_SMALL_ACTION_RANGE,
): number {
  const r = Math.min(1, Math.max(0, random()))
  return Math.round(range.minMs + (range.maxMs - range.minMs) * r)
}
