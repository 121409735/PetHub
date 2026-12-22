import type { AtlasAnimation } from './atlas'

export interface Playback {
  animation: string
  elapsedMs: number
  finished: boolean
}

export interface PlaybackStep {
  playback: Playback
  frameSlot: number
  justFinished: boolean
}

export function frameDurations(animation: AtlasAnimation): number[] {
  const base = 1000 / animation.fps
  const weights = animation.weights
  if (weights === undefined) return animation.frames.map(() => base)
  const total = weights.reduce((sum, w) => sum + w, 0)
  return weights.map((w) => (base * w * weights.length) / total)
}

export function animationDurationMs(animation: AtlasAnimation): number {
  return frameDurations(animation).reduce((sum, d) => sum + d, 0)
}

function frameIndexAt(durations: number[], elapsedMs: number): number {
  let acc = 0
  for (let i = 0; i < durations.length; i += 1) {
    acc += durations[i]
    if (elapsedMs < acc) return i
  }
  return durations.length - 1
}

export function startPlayback(animation: string): Playback {
  return { animation, elapsedMs: 0, finished: false }
}

export function advancePlayback(
  playback: Playback,
  animation: AtlasAnimation,
  dtMs: number,
): PlaybackStep {
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0
  const durations = frameDurations(animation)
  const count = animation.frames.length
  const duration = durations.reduce((sum, d) => sum + d, 0)

  if (animation.loop) {
    const elapsed = (playback.elapsedMs + dt) % duration
    return {
      playback: { animation: playback.animation, elapsedMs: elapsed, finished: false },
      frameSlot: animation.frames[frameIndexAt(durations, elapsed)],
      justFinished: false,
    }
  }

  if (playback.finished) {
    return {
      playback,
      frameSlot: animation.frames[count - 1],
      justFinished: false,
    }
  }

  const elapsed = playback.elapsedMs + dt
  if (elapsed >= duration) {
    return {
      playback: { animation: playback.animation, elapsedMs: duration, finished: true },
      frameSlot: animation.frames[count - 1],
      justFinished: true,
    }
  }
  return {
    playback: { animation: playback.animation, elapsedMs: elapsed, finished: false },
    frameSlot: animation.frames[frameIndexAt(durations, elapsed)],
    justFinished: false,
  }
}
