export interface ClickTimings {
  doubleThresholdMs: number
  annoyanceWindowMs: number
  annoyanceThreshold: number
}

export const DEFAULT_CLICK_TIMINGS: ClickTimings = {
  doubleThresholdMs: 250,
  annoyanceWindowMs: 2000,
  annoyanceThreshold: 5,
}

export interface ClickState {
  lastClickAt: number | null
  pendingDoubleAt: number | null
  pokeTimes: number[]
}

export type ClickEvent = 'single' | 'annoyed' | 'pendingDouble' | 'none'

export interface ClickResult {
  state: ClickState
  event: ClickEvent
}

export function createClickState(): ClickState {
  return { lastClickAt: null, pendingDoubleAt: null, pokeTimes: [] }
}

function resetState(): ClickState {
  return { lastClickAt: null, pendingDoubleAt: null, pokeTimes: [] }
}

export function handleClick(
  state: ClickState,
  now: number,
  timings: ClickTimings = DEFAULT_CLICK_TIMINGS,
): ClickResult {
  const { doubleThresholdMs, annoyanceWindowMs, annoyanceThreshold } = timings
  let last = state.lastClickAt
  let pending = state.pendingDoubleAt

  if (pending !== null && now - pending > doubleThresholdMs) {
    pending = null
    last = null
  }

  const pokeTimes = state.pokeTimes.filter((t) => t <= now && now - t <= annoyanceWindowMs)
  pokeTimes.push(now)

  // 等待判定双击期间又点了第三下：不是双击，取消挂起按连续戳处理
  if (pending !== null && now - pending <= doubleThresholdMs) {
    if (pokeTimes.length >= annoyanceThreshold) {
      return { state: resetState(), event: 'annoyed' }
    }
    return {
      state: { lastClickAt: now, pendingDoubleAt: null, pokeTimes },
      event: 'single',
    }
  }

  if (last !== null && now - last <= doubleThresholdMs) {
    if (pokeTimes.length >= annoyanceThreshold) {
      return { state: resetState(), event: 'annoyed' }
    }
    return {
      state: { lastClickAt: now, pendingDoubleAt: now, pokeTimes },
      event: 'pendingDouble',
    }
  }

  if (pokeTimes.length >= annoyanceThreshold) {
    return { state: resetState(), event: 'annoyed' }
  }
  return {
    state: { lastClickAt: now, pendingDoubleAt: null, pokeTimes },
    event: 'single',
  }
}

export function resolvePendingDouble(
  state: ClickState,
  now: number,
  timings: ClickTimings = DEFAULT_CLICK_TIMINGS,
): { state: ClickState; double: boolean } {
  if (state.pendingDoubleAt === null) {
    return { state, double: false }
  }
  if (now - state.pendingDoubleAt >= timings.doubleThresholdMs) {
    return { state: resetState(), double: true }
  }
  return { state, double: false }
}
