import { describe, expect, it } from 'vitest'
import {
  animationFor,
  createMachineState,
  transition,
  type PetMachineEvent,
  type PetMachineState,
  type PetPhase,
} from './machine'

type EventType = Exclude<PetMachineEvent['type'], 'nightChange'>

const sampleEvent: Record<EventType, PetMachineEvent> = {
  smallActionDue: { type: 'smallActionDue' },
  petted: { type: 'petted' },
  annoyedStrike: { type: 'annoyedStrike' },
  dragStart: { type: 'dragStart' },
  dragEnd: { type: 'dragEnd' },
  animationDone: { type: 'animationDone' },
  panelOpen: { type: 'panelOpen' },
  panelDocked: { type: 'panelDocked' },
  lieDown: { type: 'lieDown' },
  panelClose: { type: 'panelClose' },
}

const eventTypes: EventType[] = [
  'smallActionDue',
  'petted',
  'annoyedStrike',
  'dragStart',
  'dragEnd',
  'animationDone',
  'panelOpen',
  'panelDocked',
  'lieDown',
  'panelClose',
]

const matrix: Record<PetPhase, Record<EventType, PetPhase | null>> = {
  idle: {
    smallActionDue: 'smallAction',
    petted: 'pet',
    annoyedStrike: 'annoyed',
    dragStart: 'dragging',
    dragEnd: null,
    animationDone: null,
    panelOpen: 'walking',
    panelDocked: null,
    lieDown: null,
    panelClose: null,
  },
  smallAction: {
    smallActionDue: null,
    petted: 'pet',
    annoyedStrike: 'annoyed',
    dragStart: 'dragging',
    dragEnd: null,
    animationDone: 'idle',
    panelOpen: 'walking',
    panelDocked: null,
    lieDown: null,
    panelClose: null,
  },
  pet: {
    smallActionDue: null,
    petted: 'pet',
    annoyedStrike: 'annoyed',
    dragStart: 'dragging',
    dragEnd: null,
    animationDone: 'idle',
    panelOpen: 'walking',
    panelDocked: null,
    lieDown: null,
    panelClose: null,
  },
  annoyed: {
    smallActionDue: null,
    petted: null,
    annoyedStrike: null,
    dragStart: 'dragging',
    dragEnd: null,
    animationDone: 'idle',
    panelOpen: 'walking',
    panelDocked: null,
    lieDown: null,
    panelClose: null,
  },
  dragging: {
    smallActionDue: null,
    petted: null,
    annoyedStrike: null,
    dragStart: null,
    dragEnd: 'idle',
    animationDone: null,
    panelOpen: null,
    panelDocked: null,
    lieDown: null,
    panelClose: null,
  },
  walking: {
    smallActionDue: null,
    petted: null,
    annoyedStrike: null,
    dragStart: null,
    dragEnd: null,
    animationDone: null,
    panelOpen: null,
    panelDocked: 'work',
    lieDown: null,
    panelClose: 'idle',
  },
  work: {
    smallActionDue: null,
    petted: null,
    annoyedStrike: null,
    dragStart: null,
    dragEnd: null,
    animationDone: null,
    panelOpen: null,
    panelDocked: null,
    lieDown: 'lie',
    panelClose: 'idle',
  },
  lie: {
    smallActionDue: null,
    petted: null,
    annoyedStrike: null,
    dragStart: null,
    dragEnd: null,
    animationDone: null,
    panelOpen: null,
    panelDocked: null,
    lieDown: null,
    panelClose: 'idle',
  },
}

function stateOf(phase: PetPhase, night = false): PetMachineState {
  return { phase, night }
}

describe('宠物状态机转换矩阵', () => {
  const phases: PetPhase[] = [
    'idle',
    'smallAction',
    'pet',
    'annoyed',
    'dragging',
    'walking',
    'work',
    'lie',
  ]

  for (const phase of phases) {
    for (const eventType of eventTypes) {
      const expected = matrix[phase][eventType]
      it(`${phase} + ${eventType} → ${expected ?? '拒绝'}`, () => {
        const before = stateOf(phase)
        const result = transition(before, sampleEvent[eventType])
        if (expected === null) {
          expect(result.accepted).toBe(false)
          expect(result.state).toEqual(before)
        } else {
          expect(result.accepted).toBe(true)
          expect(result.state.phase).toBe(expected)
          expect(result.state.night).toBe(before.night)
        }
      })
    }
  }

  it('面板打开后先走到面板顶边，到达后进入工作态，再趴下，关闭后回到待机', () => {
    let state = createMachineState(false)
    state = transition(state, { type: 'panelOpen' }).state
    expect(state.phase).toBe('walking')
    expect(animationFor(state)).toBe('walk')
    state = transition(state, { type: 'panelDocked' }).state
    expect(state.phase).toBe('work')
    state = transition(state, { type: 'lieDown' }).state
    expect(state.phase).toBe('lie')
    state = transition(state, { type: 'panelClose' }).state
    expect(state.phase).toBe('idle')
  })

  it('行走途中关闭面板直接回待机', () => {
    let state = createMachineState(false)
    state = transition(state, { type: 'panelOpen' }).state
    expect(state.phase).toBe('walking')
    const closed = transition(state, { type: 'panelClose' })
    expect(closed.accepted).toBe(true)
    expect(closed.state.phase).toBe('idle')
  })

  it('深夜变更在任何阶段都生效', () => {
    for (const phase of phases) {
      const before = stateOf(phase, false)
      const turnedNight = transition(before, { type: 'nightChange', night: true })
      expect(turnedNight.accepted).toBe(true)
      expect(turnedNight.state).toEqual(stateOf(phase, true))
      const same = transition(turnedNight.state, { type: 'nightChange', night: true })
      expect(same.accepted).toBe(false)
      expect(same.state).toEqual(stateOf(phase, true))
    }
  })
})

describe('animationFor', () => {
  it('待机按昼夜选 idle / sleepy，其它阶段对应固定动画', () => {
    expect(animationFor(stateOf('idle', false))).toBe('idle')
    expect(animationFor(stateOf('idle', true))).toBe('sleepy')
    expect(animationFor(stateOf('smallAction'))).toBe('smallAction')
    expect(animationFor(stateOf('pet'))).toBe('pet')
    expect(animationFor(stateOf('annoyed'))).toBe('annoyed')
    expect(animationFor(stateOf('dragging'))).toBe('drag')
    expect(animationFor(stateOf('walking'))).toBe('walk')
    expect(animationFor(stateOf('work', true))).toBe('work')
    expect(animationFor(stateOf('lie', true))).toBe('lie')
  })

  it('createMachineState 默认白天待机', () => {
    expect(createMachineState()).toEqual({ phase: 'idle', night: false })
    expect(createMachineState(true)).toEqual({ phase: 'idle', night: true })
  })
})
