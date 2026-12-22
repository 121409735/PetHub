import { describe, expect, it } from 'vitest'
import atlasJson from '../../assets/avatars/builtin-atlas/pet-atlas.json'
import avatarJson from '../../assets/avatars/builtin-atlas/avatar.json'
import { parseAvatarManifest } from '../../../../shared/avatar'
import { parseAtlas } from '../../pet/atlas'
import type { AvatarAction } from '../types'
import { createAtlasAdapter } from './adapter'

const atlas = parseAtlas(atlasJson)
const parsedManifest = parseAvatarManifest(avatarJson)
if (!parsedManifest.ok) throw new Error(parsedManifest.error)
const manifest = parsedManifest.manifest

interface DrawnFrame {
  slot: number
  alpha: number
}

function createFakeCanvas(): { canvas: HTMLCanvasElement; drawn: DrawnFrame[] } {
  const drawn: DrawnFrame[] = []
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    clearRect() {},
    drawImage(_image: unknown, sx: number, sy: number, sw: number, sh: number): void {
      const slot = (sy / atlas.meta.frameHeight) * atlas.meta.columns + sx / atlas.meta.frameWidth
      drawn.push({ slot, alpha: ctx.globalAlpha })
      void sw
      void sh
    },
    getImageData(_x: number, _y: number, w: number, h: number) {
      return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }
    },
  }
  const canvas = {
    width: 0,
    height: 0,
    getContext: (id: string) => (id === '2d' ? ctx : null),
  }
  return { canvas: canvas as unknown as HTMLCanvasElement, drawn }
}

function createAdapter(): {
  adapter: ReturnType<typeof createAtlasAdapter>
  drawn: DrawnFrame[]
} {
  const { canvas, drawn } = createFakeCanvas()
  const adapter = createAtlasAdapter({
    canvas,
    image: { complete: true, naturalWidth: 1024 } as unknown as HTMLImageElement,
    atlas,
    manifest,
    size: { width: 128, height: 128 },
    dpr: 1,
  })
  return { adapter, drawn }
}

/** 播放指定语义动作 3 秒，收集交叉淡化结束后真正绘制的图集帧槽 */
function playedSlots(action: AvatarAction, durationMs = 3000): number[] {
  const { adapter, drawn } = createAdapter()
  adapter.setAction(action)
  for (let elapsed = 0; elapsed < durationMs; elapsed += 16) adapter.tick(16)
  adapter.dispose()
  const slots = new Set(drawn.filter((frame) => frame.alpha >= 0.99).map((frame) => frame.slot))
  return [...slots].sort((a, b) => a - b)
}

const EXPECTED_SLOTS: Record<AvatarAction, number[]> = {
  idle: [0],
  walk: [1, 2],
  sleepy: [0, 4],
  stretch: [0, 8],
  lookAround: [0, 9, 10],
  tidy: [0],
  pet: [0, 11],
  annoyed: [0, 12],
  drag: [13],
  work: [14],
  lie: [15],
  eat: [0, 16],
  drink: [0, 17],
  cook: [0, 18],
  read: [19],
  write: [20],
  listenMusic: [21],
  playGame: [22],
  think: [23],
  celebrate: [0, 24],
  wave: [0, 25],
  heart: [0, 26],
  yawn: [0, 27],
}

describe('内置图集：每个语义动作都会真正绘制对应姿态帧', () => {
  for (const action of Object.keys(EXPECTED_SLOTS) as AvatarAction[]) {
    it(`${action} → 帧槽 [${EXPECTED_SLOTS[action].join(', ')}]`, () => {
      expect(playedSlots(action)).toEqual(EXPECTED_SLOTS[action])
    })
  }
})
