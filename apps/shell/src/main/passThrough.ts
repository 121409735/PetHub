export interface PassThroughState {
  ignore: boolean
  desired: boolean
  lastSwitchAt: number | null
}

export interface PassThroughResult {
  state: PassThroughState
  apply: boolean | null
}

export const PASS_THROUGH_COOLDOWN_MS = 60

export function createPassThroughState(): PassThroughState {
  return { ignore: true, desired: true, lastSwitchAt: null }
}

export function forcePassThrough(ignore: boolean, now: number): PassThroughState {
  return { ignore, desired: ignore, lastSwitchAt: now }
}

export function requestPassThrough(
  state: PassThroughState,
  ignore: boolean,
  now: number,
  cooldown = PASS_THROUGH_COOLDOWN_MS,
): PassThroughResult {
  if (ignore === state.ignore) {
    return { state: { ...state, desired: ignore }, apply: null }
  }
  if (state.lastSwitchAt === null || now - state.lastSwitchAt >= cooldown) {
    return { state: { ignore, desired: ignore, lastSwitchAt: now }, apply: ignore }
  }
  return { state: { ...state, desired: ignore }, apply: null }
}

export function flushPassThrough(
  state: PassThroughState,
  now: number,
  cooldown = PASS_THROUGH_COOLDOWN_MS,
): PassThroughResult {
  if (state.desired === state.ignore) return { state, apply: null }
  if (state.lastSwitchAt === null || now - state.lastSwitchAt >= cooldown) {
    return {
      state: { ignore: state.desired, desired: state.desired, lastSwitchAt: now },
      apply: state.desired,
    }
  }
  return { state, apply: null }
}

export function pendingPassThroughDelay(
  state: PassThroughState,
  now: number,
  cooldown = PASS_THROUGH_COOLDOWN_MS,
): number | null {
  if (state.desired === state.ignore) return null
  if (state.lastSwitchAt === null) return 0
  return Math.max(0, cooldown - (now - state.lastSwitchAt))
}
