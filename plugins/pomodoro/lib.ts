export const POMODORO_DURATION_MS = 25 * 60_000

export type PomodoroStatus = 'idle' | 'running' | 'paused'

export interface PomodoroState {
  status: PomodoroStatus
  durationMs: number
  endsAt: number | null
  remainingMs: number
}

export function createPomodoro(durationMs = POMODORO_DURATION_MS): PomodoroState {
  const safeDuration =
    Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : POMODORO_DURATION_MS
  return { status: 'idle', durationMs: safeDuration, endsAt: null, remainingMs: safeDuration }
}

export function remainingAt(state: PomodoroState, now: number): number {
  if (state.status === 'running' && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now)
  }
  if (state.status === 'paused') return Math.max(0, state.remainingMs)
  return state.durationMs
}

export function startPomodoro(state: PomodoroState, now: number): PomodoroState {
  if (state.status === 'running') return state
  const remaining = remainingAt(state, now)
  return { ...state, status: 'running', endsAt: now + remaining, remainingMs: remaining }
}

export function pausePomodoro(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== 'running') return state
  const remaining = remainingAt(state, now)
  return { ...state, status: 'paused', endsAt: null, remainingMs: remaining }
}

export function resetPomodoro(state: PomodoroState): PomodoroState {
  return {
    status: 'idle',
    durationMs: state.durationMs,
    endsAt: null,
    remainingMs: state.durationMs,
  }
}

export function settlePomodoro(
  state: PomodoroState,
  now: number,
): { state: PomodoroState; finished: boolean } {
  if (state.status !== 'running' || state.endsAt === null || now < state.endsAt) {
    return { state, finished: false }
  }
  return { state: resetPomodoro(state), finished: true }
}

export function progressPercent(state: PomodoroState, now: number): number {
  if (state.durationMs <= 0) return 0
  const elapsed = state.durationMs - remainingAt(state, now)
  const percent = (elapsed / state.durationMs) * 100
  return Math.min(100, Math.max(0, Math.round(percent)))
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function sanitizePomodoroState(raw: unknown, now: number): PomodoroState {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return createPomodoro()
  const record = raw as Record<string, unknown>
  const durationMs =
    typeof record.durationMs === 'number' &&
    Number.isFinite(record.durationMs) &&
    record.durationMs > 0
      ? Math.round(record.durationMs)
      : POMODORO_DURATION_MS
  const base = createPomodoro(durationMs)
  if (record.status === 'running') {
    const endsAt =
      typeof record.endsAt === 'number' && Number.isFinite(record.endsAt) ? record.endsAt : null
    if (endsAt === null) return base
    if (endsAt <= now) return base
    return { status: 'running', durationMs, endsAt, remainingMs: endsAt - now }
  }
  if (record.status === 'paused') {
    const remainingMs =
      typeof record.remainingMs === 'number' && Number.isFinite(record.remainingMs)
        ? Math.min(durationMs, Math.max(0, Math.round(record.remainingMs)))
        : durationMs
    return { status: 'paused', durationMs, endsAt: null, remainingMs }
  }
  return base
}
