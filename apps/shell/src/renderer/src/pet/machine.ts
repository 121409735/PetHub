import type { AnimationName } from './atlas'

export type PetPhase =
  'idle' | 'smallAction' | 'pet' | 'annoyed' | 'dragging' | 'walking' | 'work' | 'lie'

export interface PetMachineState {
  phase: PetPhase
  night: boolean
}

export type PetMachineEvent =
  | { type: 'nightChange'; night: boolean }
  | { type: 'smallActionDue' }
  | { type: 'petted' }
  | { type: 'annoyedStrike' }
  | { type: 'dragStart' }
  | { type: 'dragEnd' }
  | { type: 'animationDone' }
  | { type: 'panelOpen' }
  | { type: 'panelDocked' }
  | { type: 'lieDown' }
  | { type: 'panelClose' }

export interface TransitionResult {
  state: PetMachineState
  accepted: boolean
}

export function createMachineState(night = false): PetMachineState {
  return { phase: 'idle', night }
}

export function animationFor(state: PetMachineState): AnimationName {
  switch (state.phase) {
    case 'idle':
      return state.night ? 'sleepy' : 'idle'
    case 'smallAction':
      return 'smallAction'
    case 'pet':
      return 'pet'
    case 'annoyed':
      return 'annoyed'
    case 'dragging':
      return 'drag'
    case 'walking':
      return 'walk'
    case 'work':
      return 'work'
    case 'lie':
      return 'lie'
  }
}

function panelTransitions(state: PetMachineState, event: PetMachineEvent): TransitionResult | null {
  if (event.type === 'panelOpen') {
    if (
      state.phase === 'idle' ||
      state.phase === 'smallAction' ||
      state.phase === 'pet' ||
      state.phase === 'annoyed'
    ) {
      return { state: { ...state, phase: 'walking' }, accepted: true }
    }
    return { state, accepted: false }
  }
  if (event.type === 'panelDocked') {
    if (state.phase === 'walking') return { state: { ...state, phase: 'work' }, accepted: true }
    return { state, accepted: false }
  }
  if (event.type === 'lieDown') {
    if (state.phase === 'work') return { state: { ...state, phase: 'lie' }, accepted: true }
    return { state, accepted: false }
  }
  if (event.type === 'panelClose') {
    if (state.phase === 'walking' || state.phase === 'work' || state.phase === 'lie') {
      return { state: { ...state, phase: 'idle' }, accepted: true }
    }
    return { state, accepted: false }
  }
  return null
}

export function transition(state: PetMachineState, event: PetMachineEvent): TransitionResult {
  if (event.type === 'nightChange') {
    if (state.night === event.night) return { state, accepted: false }
    return { state: { ...state, night: event.night }, accepted: true }
  }

  const panelResult = panelTransitions(state, event)
  if (panelResult !== null) return panelResult

  switch (state.phase) {
    case 'idle': {
      if (event.type === 'smallActionDue')
        return { state: { ...state, phase: 'smallAction' }, accepted: true }
      if (event.type === 'petted') return { state: { ...state, phase: 'pet' }, accepted: true }
      if (event.type === 'annoyedStrike')
        return { state: { ...state, phase: 'annoyed' }, accepted: true }
      if (event.type === 'dragStart')
        return { state: { ...state, phase: 'dragging' }, accepted: true }
      return { state, accepted: false }
    }
    case 'smallAction': {
      if (event.type === 'animationDone')
        return { state: { ...state, phase: 'idle' }, accepted: true }
      if (event.type === 'petted') return { state: { ...state, phase: 'pet' }, accepted: true }
      if (event.type === 'annoyedStrike')
        return { state: { ...state, phase: 'annoyed' }, accepted: true }
      if (event.type === 'dragStart')
        return { state: { ...state, phase: 'dragging' }, accepted: true }
      return { state, accepted: false }
    }
    case 'pet': {
      if (event.type === 'animationDone')
        return { state: { ...state, phase: 'idle' }, accepted: true }
      if (event.type === 'petted') return { state, accepted: true }
      if (event.type === 'annoyedStrike')
        return { state: { ...state, phase: 'annoyed' }, accepted: true }
      if (event.type === 'dragStart')
        return { state: { ...state, phase: 'dragging' }, accepted: true }
      return { state, accepted: false }
    }
    case 'annoyed': {
      if (event.type === 'animationDone')
        return { state: { ...state, phase: 'idle' }, accepted: true }
      if (event.type === 'dragStart')
        return { state: { ...state, phase: 'dragging' }, accepted: true }
      return { state, accepted: false }
    }
    case 'dragging': {
      if (event.type === 'dragEnd') return { state: { ...state, phase: 'idle' }, accepted: true }
      return { state, accepted: false }
    }
    case 'walking':
      return { state, accepted: false }
    case 'work':
    case 'lie':
      return { state, accepted: false }
  }
}
