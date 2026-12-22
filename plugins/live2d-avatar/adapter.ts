import { resolveMotion, type MotionActions } from './motion'

export interface Live2DMotionOptions {
  loop: boolean
  bounce?: boolean
}

export interface Live2DModelHandle {
  setMotion(group: string, options: Live2DMotionOptions): void
  update(dtMs: number): void
  hitTest(x: number, y: number): boolean
  resize?(width: number, height: number, dpr: number): void
  dispose(): void
}

export interface Live2DRuntimeCreateOptions {
  canvas: HTMLCanvasElement
  modelUrl: string
  width: number
  height: number
  dpr: number
}

export interface Live2DRuntime {
  create(options: Live2DRuntimeCreateOptions): Promise<Live2DModelHandle>
}

export interface Live2DAdapter {
  setAction(action: string, opts?: { dropBounce?: boolean }): void
  tick(dtMs: number): { finished?: boolean }
  hitTest(x: number, y: number): boolean
  resize(size: { width: number; height: number }, dpr: number): void
  dispose(): void
  currentMotion(): { group: string; loop: boolean } | null
}

export function createLive2DAdapter(model: Live2DModelHandle, actions: MotionActions): Live2DAdapter {
  let current: { group: string; loop: boolean } | null = null
  let disposed = false

  return {
    setAction(action, opts) {
      if (disposed) return
      const decision = resolveMotion(action, actions, current?.group ?? null)
      if (decision.type !== 'switch') return
      current = { group: decision.group, loop: decision.loop }
      const options: Live2DMotionOptions = { loop: decision.loop }
      if (opts?.dropBounce === true) options.bounce = true
      model.setMotion(decision.group, options)
    },
    tick(dtMs) {
      if (!disposed) model.update(dtMs)
      return {}
    },
    hitTest(x, y) {
      if (disposed) return false
      return model.hitTest(x, y)
    },
    resize(size, dpr) {
      if (disposed) return
      model.resize?.(size.width, size.height, dpr)
    },
    dispose() {
      if (disposed) return
      disposed = true
      model.dispose()
    },
    currentMotion() {
      return current
    },
  }
}