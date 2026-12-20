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

export function startPlayback(animation: string): Playback {
  return { animation, elapsedMs: 0, finished: false }
}

export function advancePlayback(
  playback: Playback,
  animation: AtlasAnimation,
  dtMs: number,
): PlaybackStep {
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0
  const count = animation.frames.length
  const frameDuration = 1000 / animation.fps
  const duration = frameDuration * count

  if (animation.loop) {
    const elapsed = (playback.elapsedMs + dt) % duration
    const index = Math.min(count - 1, Math.floor(elapsed / frameDuration))
    return {
      playback: { animation: playback.animation, elapsedMs: elapsed, finished: false },
      frameSlot: animation.frames[index],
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
  const index = Math.min(count - 1, Math.floor(elapsed / frameDuration))
  return {
    playback: { animation: playback.animation, elapsedMs: elapsed, finished: false },
    frameSlot: animation.frames[index],
    justFinished: false,
  }
}
