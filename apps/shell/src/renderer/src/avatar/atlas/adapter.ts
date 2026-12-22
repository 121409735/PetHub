import { frameRect, type PetAtlas } from '../../pet/atlas'
import { canvasBackingSize } from '../../pet/dpi'
import { isHitAtPixel, type PixelBuffer } from '../../pet/hit'
import { DROP_REBOUND_MS, sampleMotion, type MotionPose } from '../../pet/motion'
import { advancePlayback, startPlayback } from '../../pet/playback'
import type { SmallActionKind } from '../../pet/smallAction'
import type {
  AvatarAction,
  AvatarAdapterV0,
  AvatarManifest,
  AvatarSize,
  AvatarTickResult,
} from '../types'

const CROSSFADE_MS = 120
const LOOP_ACTIONS: ReadonlySet<AvatarAction> = new Set([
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
const SMALL_ACTIONS: ReadonlySet<AvatarAction> = new Set(['stretch', 'lookAround', 'tidy'])

export interface AtlasAdapterOptions {
  canvas: HTMLCanvasElement
  image: HTMLImageElement
  atlas: PetAtlas
  manifest: AvatarManifest
  size: AvatarSize
  dpr: number
  onError?: (message: string) => void
}

export function resolveAtlasAnimation(
  atlas: PetAtlas,
  manifest: AvatarManifest,
  action: AvatarAction,
): string | null {
  const mapped = manifest.actions[action] ?? action
  if (atlas.animations[mapped] !== undefined) return mapped
  if (LOOP_ACTIONS.has(action)) return null
  if (atlas.animations.idle !== undefined) return 'idle'
  const first = Object.keys(atlas.animations)[0]
  return first ?? null
}

export function createAtlasAdapter(options: AtlasAdapterOptions): AvatarAdapterV0 {
  const { canvas, image, atlas, manifest } = options
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('无法获取 2D 画布上下文')

  let size: AvatarSize = { ...options.size }
  let dpr = options.dpr
  let disposed = false

  let nowMs = 0
  let currentAtlasName = resolveAtlasAnimation(atlas, manifest, 'idle') ?? 'idle'
  let currentAction: AvatarAction = 'idle'
  let playback = startPlayback(currentAtlasName)
  let currentSlot = atlas.animations[currentAtlasName]?.frames[0] ?? 0
  let fadeFromSlot: number | null = null
  let fadeStartedAt = 0
  let actionState: { kind: SmallActionKind; startedAt: number } | null = null
  let dropStartedAt: number | null = null

  let hitPixels: PixelBuffer | null = null
  let hitWidth = 0
  let hitHeight = 0
  let lastDrawKey = ''

  const drawSprite = (slot: number, alpha: number, pose: MotionPose): void => {
    const rect = frameRect(atlas, slot)
    const ax = (atlas.meta.anchor.x / atlas.meta.frameWidth) * size.width
    const ay = (atlas.meta.anchor.y / atlas.meta.frameHeight) * size.height
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(ax + pose.tx, ay + pose.ty)
    ctx.rotate((pose.rot * Math.PI) / 180)
    ctx.scale(pose.sx, pose.sy)
    ctx.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, -ax, -ay, size.width, size.height)
    ctx.restore()
  }

  return {
    setAction(action, opts): void {
      if (disposed) return
      const next = resolveAtlasAnimation(atlas, manifest, action)
      if (next === null) {
        if (opts?.dropBounce === true) dropStartedAt = nowMs
        return
      }
      if (next !== currentAtlasName) {
        fadeFromSlot = currentSlot
        fadeStartedAt = nowMs
      }
      currentAtlasName = next
      currentAction = action
      playback = startPlayback(next)
      actionState = SMALL_ACTIONS.has(action)
        ? { kind: action as SmallActionKind, startedAt: nowMs }
        : null
      if (opts?.dropBounce === true) dropStartedAt = nowMs
    },

    tick(dtMs): AvatarTickResult {
      if (disposed) return {}
      const dt = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(100, dtMs) : 0
      nowMs += dt
      if (dropStartedAt !== null && nowMs - dropStartedAt >= DROP_REBOUND_MS) dropStartedAt = null

      const animation = atlas.animations[currentAtlasName] ?? atlas.animations.idle
      if (animation === undefined) return {}
      const step = advancePlayback(playback, animation, dt)
      playback = step.playback

      let fadeT = 1
      if (fadeFromSlot !== null) {
        fadeT = Math.min(1, (nowMs - fadeStartedAt) / CROSSFADE_MS)
        if (fadeT >= 1) fadeFromSlot = null
      }
      const pose = sampleMotion({
        animation: currentAction,
        nowMs,
        action: actionState,
        dropStartedAt,
      })

      if (image.complete && image.naturalWidth > 0) {
        const liveDpr =
          typeof window !== 'undefined' && window.devicePixelRatio > 0
            ? window.devicePixelRatio
            : dpr
        const backingWidth = canvasBackingSize(size.width, liveDpr)
        const backingHeight = canvasBackingSize(size.height, liveDpr)
        const q = (value: number): number => Math.round(value * 50) / 50
        const drawKey = [
          step.frameSlot,
          backingWidth,
          backingHeight,
          size.width,
          size.height,
          fadeFromSlot ?? -1,
          Math.round(fadeT * 20),
          q(pose.tx),
          q(pose.ty),
          q(pose.sx * 100) / 100,
          q(pose.sy * 100) / 100,
          q(pose.rot),
        ].join(':')
        if (drawKey !== lastDrawKey) {
          lastDrawKey = drawKey
          currentSlot = step.frameSlot
          if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
            canvas.width = backingWidth
            canvas.height = backingHeight
          }
          const scaleX = backingWidth / size.width
          const scaleY = backingHeight / size.height
          ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
          ctx.clearRect(0, 0, size.width, size.height)
          if (fadeFromSlot !== null) drawSprite(fadeFromSlot, 1 - fadeT, pose)
          drawSprite(step.frameSlot, fadeFromSlot !== null ? fadeT : 1, pose)
          hitWidth = backingWidth
          hitHeight = backingHeight
          try {
            hitPixels = ctx.getImageData(0, 0, backingWidth, backingHeight)
          } catch (error) {
            hitPixels = null
            options.onError?.(error instanceof Error ? error.message : '读取像素失败')
          }
        }
      }

      return step.justFinished ? { finished: true } : {}
    },

    hitTest(x: number, y: number): boolean {
      if (disposed || hitPixels === null || hitWidth <= 0 || hitHeight <= 0) return false
      if (x < 0 || y < 0 || x >= size.width || y >= size.height) return false
      const px = Math.min(hitWidth - 1, Math.floor((x / size.width) * hitWidth))
      const py = Math.min(hitHeight - 1, Math.floor((y / size.height) * hitHeight))
      return isHitAtPixel(hitPixels, px, py)
    },

    resize(nextSize, nextDpr): void {
      size = { ...nextSize }
      dpr = nextDpr
      lastDrawKey = ''
    },

    dispose(): void {
      disposed = true
      hitPixels = null
    },
  }
}
