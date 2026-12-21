import { describe, expect, it } from 'vitest'
import rawAtlas from '../assets/pet/placeholder-atlas.json'
import { frameRect, parseAtlas } from './atlas'

describe('atlas', () => {
  it('占位图集声明符合约定：8 组动画、256 帧、固定锚点', () => {
    const atlas = parseAtlas(rawAtlas)
    expect(atlas.meta.frameWidth).toBe(256)
    expect(atlas.meta.frameHeight).toBe(256)
    expect(atlas.meta.anchor).toEqual({ x: 128, y: 256 })
    expect(Object.keys(atlas.animations).sort()).toEqual(
      ['annoyed', 'drag', 'idle', 'lie', 'pet', 'sleepy', 'smallAction', 'work'].sort(),
    )
    for (const anim of Object.values(atlas.animations)) {
      expect(anim.frames.length).toBeGreaterThan(0)
      expect(anim.fps).toBeGreaterThan(0)
    }
  })

  it('帧槽位换算为图集矩形', () => {
    const atlas = parseAtlas(rawAtlas)
    expect(frameRect(atlas, 0)).toEqual({ sx: 0, sy: 0, sw: 256, sh: 256 })
    expect(frameRect(atlas, 5)).toEqual({ sx: 256, sy: 256, sw: 256, sh: 256 })
    expect(frameRect(atlas, 21)).toEqual({ sx: 256, sy: 1280, sw: 256, sh: 256 })
  })

  it('非法图集抛错', () => {
    expect(() => parseAtlas(null)).toThrow()
    expect(() => parseAtlas({})).toThrow()
    expect(() =>
      parseAtlas({
        meta: {
          image: 'a.png',
          frameWidth: 256,
          frameHeight: 256,
          columns: 4,
          anchor: { x: 0, y: 0 },
        },
        animations: { idle: { fps: 0, loop: true, frames: [0] } },
      }),
    ).toThrow()
    expect(() =>
      parseAtlas({
        meta: {
          image: 'a.png',
          frameWidth: 256,
          frameHeight: 256,
          columns: 4,
          anchor: { x: 0, y: 0 },
        },
        animations: { idle: { fps: 6, loop: true, frames: [] } },
      }),
    ).toThrow()
    expect(() =>
      parseAtlas({
        meta: {
          image: 'a.png',
          frameWidth: 256,
          frameHeight: 256,
          columns: 2.5,
          anchor: { x: 0, y: 0 },
        },
        animations: { idle: { fps: 6, loop: true, frames: [0] } },
      }),
    ).toThrow()
  })
})
