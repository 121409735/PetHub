export type MotionActions = Partial<Record<string, string>>

export type MotionDecision = { type: 'switch'; group: string; loop: boolean } | { type: 'keep' }

const LOOP_SEMANTICS: ReadonlySet<string> = new Set([
  'drag',
  'work',
  'lie',
  'walk',
  'eat',
  'drink',
  'cook',
  'read',
  'write',
  'listenMusic',
  'playGame',
  'think',
  'wave',
  'heart',
])

function mappedGroup(actions: MotionActions, action: string): string | null {
  const group = actions[action]
  return typeof group === 'string' && group !== '' ? group : null
}

export function resolveMotion(
  action: string,
  actions: MotionActions,
  previousGroup: string | null,
): MotionDecision {
  const group = mappedGroup(actions, action)
  if (group !== null) {
    return { type: 'switch', group, loop: action === 'idle' || LOOP_SEMANTICS.has(action) }
  }
  if (LOOP_SEMANTICS.has(action)) return { type: 'keep' }
  if (action === 'idle') return { type: 'keep' }
  const idle = mappedGroup(actions, 'idle')
  if (idle !== null && idle !== previousGroup) {
    return { type: 'switch', group: idle, loop: true }
  }
  return { type: 'keep' }
}

export function resolveModelUrl(resources: Record<string, string>, baseUrl: string | null): string {
  const model = resources.model
  if (typeof model !== 'string' || model.trim() === '') {
    throw new Error('Live2D 形象清单缺少 resources.model')
  }
  if (baseUrl === null || baseUrl === '') {
    throw new Error('Live2D 形象缺少资源基地址（仅用户形象包支持）')
  }
  return new URL(model, baseUrl).toString()
}
