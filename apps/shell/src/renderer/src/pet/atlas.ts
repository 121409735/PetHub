export type AnimationName =
  'idle' | 'sleepy' | 'smallAction' | 'pet' | 'annoyed' | 'drag' | 'walk' | 'work' | 'lie'

export interface AtlasMeta {
  image: string
  frameWidth: number
  frameHeight: number
  columns: number
  anchor: { x: number; y: number }
}

export interface AtlasAnimation {
  fps: number
  loop: boolean
  frames: number[]
  weights?: number[]
}

export interface PetAtlas {
  meta: AtlasMeta
  animations: Record<string, AtlasAnimation>
}

export interface FrameRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function parseAtlas(raw: unknown): PetAtlas {
  if (typeof raw !== 'object' || raw === null) throw new Error('图集描述必须是对象')
  const record = raw as Record<string, unknown>
  const meta = record.meta as Record<string, unknown> | undefined
  const animations = record.animations as Record<string, unknown> | undefined
  if (!meta || typeof meta !== 'object') throw new Error('图集缺少 meta')
  if (!animations || typeof animations !== 'object') throw new Error('图集缺少 animations')
  const anchor = meta.anchor as Record<string, unknown> | undefined
  if (
    typeof meta.image !== 'string' ||
    !isFiniteNumber(meta.frameWidth) ||
    meta.frameWidth <= 0 ||
    !isFiniteNumber(meta.frameHeight) ||
    meta.frameHeight <= 0 ||
    !isFiniteNumber(meta.columns) ||
    meta.columns <= 0 ||
    !Number.isInteger(meta.columns) ||
    !anchor ||
    !isFiniteNumber(anchor.x) ||
    !isFiniteNumber(anchor.y)
  ) {
    throw new Error('图集 meta 非法')
  }

  const parsedAnimations: Record<string, AtlasAnimation> = {}
  for (const [name, value] of Object.entries(animations)) {
    if (typeof value !== 'object' || value === null) throw new Error(`动画 ${name} 非法`)
    const anim = value as Record<string, unknown>
    if (
      !isFiniteNumber(anim.fps) ||
      anim.fps <= 0 ||
      typeof anim.loop !== 'boolean' ||
      !Array.isArray(anim.frames) ||
      anim.frames.length === 0 ||
      !anim.frames.every((f) => Number.isInteger(f) && (f as number) >= 0)
    ) {
      throw new Error(`动画 ${name} 非法`)
    }
    const weights = anim.weights
    if (
      weights !== undefined &&
      (!Array.isArray(weights) ||
        weights.length !== anim.frames.length ||
        !weights.every((w) => isFiniteNumber(w) && w > 0))
    ) {
      throw new Error(`动画 ${name} 的 weights 非法`)
    }
    parsedAnimations[name] = {
      fps: anim.fps,
      loop: anim.loop,
      frames: anim.frames as number[],
      ...(weights !== undefined ? { weights: weights as number[] } : {}),
    }
  }

  return {
    meta: {
      image: meta.image,
      frameWidth: meta.frameWidth,
      frameHeight: meta.frameHeight,
      columns: meta.columns,
      anchor: { x: anchor.x, y: anchor.y },
    },
    animations: parsedAnimations,
  }
}

export function frameRect(atlas: PetAtlas, slot: number): FrameRect {
  const { frameWidth, frameHeight, columns } = atlas.meta
  return {
    sx: (slot % columns) * frameWidth,
    sy: Math.floor(slot / columns) * frameHeight,
    sw: frameWidth,
    sh: frameHeight,
  }
}
