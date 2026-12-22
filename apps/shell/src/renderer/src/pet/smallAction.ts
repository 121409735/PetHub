export interface SmallActionRange {
  minMs: number
  maxMs: number
}

export type SmallActionKind = 'stretch' | 'lookAround' | 'tidy'

export type SmallActionWeights = Record<SmallActionKind, number>

export const DEFAULT_SMALL_ACTION_RANGE: SmallActionRange = { minMs: 15000, maxMs: 45000 }

export const DEFAULT_SMALL_ACTION_WEIGHTS: SmallActionWeights = {
  stretch: 30,
  lookAround: 40,
  tidy: 30,
}

export function nextSmallActionDelay(
  random: () => number,
  range: SmallActionRange = DEFAULT_SMALL_ACTION_RANGE,
): number {
  const r = Math.min(1, Math.max(0, random()))
  return Math.round(range.minMs + (range.maxMs - range.minMs) * r)
}

export function pickSmallAction(
  random: () => number,
  weights: SmallActionWeights = DEFAULT_SMALL_ACTION_WEIGHTS,
): SmallActionKind {
  const kinds: SmallActionKind[] = ['stretch', 'lookAround', 'tidy']
  const total = kinds.reduce((sum, kind) => sum + Math.max(0, weights[kind]), 0)
  if (total <= 0) return 'lookAround'
  const r = Math.min(1, Math.max(0, random())) * total
  let acc = 0
  let last: SmallActionKind | null = null
  for (const kind of kinds) {
    const weight = Math.max(0, weights[kind])
    if (weight <= 0) continue
    last = kind
    acc += weight
    if (r < acc) return kind
  }
  return last ?? 'lookAround'
}
