import { useEffect, useRef } from 'react'
import atlasJson from './assets/pet/placeholder-atlas.json'
import sheetUrl from './assets/pet/placeholder-sheet.png'
import { frameRect, parseAtlas, type AnimationName, type PetAtlas } from './pet/atlas'
import {
  animationFor,
  createMachineState,
  transition,
  type PetMachineEvent,
  type PetMachineState,
} from './pet/machine'
import { isNightTime } from './pet/night'
import { advancePlayback, startPlayback } from './pet/playback'
import { nextSmallActionDelay } from './pet/smallAction'

const PET_SIZE = 64
const atlas: PetAtlas = parseAtlas(atlasJson)

export function PetCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const sheet = new Image()
    sheet.src = sheetUrl

    let raf = 0
    let lastTs: number | null = null
    let machine: PetMachineState = createMachineState(isNightTime(new Date()))
    let playback = startPlayback(animationFor(machine))
    let nextSmallActionAt = performance.now() + nextSmallActionDelay(Math.random)

    const dispatch = (event: PetMachineEvent): void => {
      const result = transition(machine, event)
      if (!result.accepted) return
      const before = animationFor(machine)
      machine = result.state
      const after = animationFor(machine)
      const restart =
        after !== before ||
        (event.type === 'petted' && after === 'pet') ||
        (event.type === 'annoyedStrike' && after === 'annoyed')
      if (restart) playback = startPlayback(after)
    }

    const frame = (ts: number): void => {
      const dt = lastTs === null ? 0 : Math.min(100, ts - lastTs)
      lastTs = ts

      const night = isNightTime(new Date())
      if (night !== machine.night) dispatch({ type: 'nightChange', night })
      if (machine.phase === 'idle' && ts >= nextSmallActionAt) {
        dispatch({ type: 'smallActionDue' })
        nextSmallActionAt = ts + nextSmallActionDelay(Math.random)
      }

      const animName: AnimationName = animationFor(machine)
      const step = advancePlayback(playback, atlas.animations[animName], dt)
      playback = step.playback

      if (sheet.complete && sheet.naturalWidth > 0) {
        const dpr = window.devicePixelRatio || 1
        const backing = Math.round(PET_SIZE * dpr)
        if (canvas.width !== backing) {
          canvas.width = backing
          canvas.height = backing
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, PET_SIZE, PET_SIZE)
        const rect = frameRect(atlas, step.frameSlot)
        ctx.drawImage(sheet, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, PET_SIZE, PET_SIZE)
      }

      if (step.justFinished) dispatch({ type: 'animationDone' })
      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <canvas
      ref={canvasRef}
      width={PET_SIZE}
      height={PET_SIZE}
      style={{ display: 'block', width: `${PET_SIZE}px`, height: `${PET_SIZE}px` }}
    />
  )
}
