import { describe, expect, it } from 'vitest'
import rawAtlas from '../assets/avatars/builtin-atlas/pet-atlas.json'
import { frameRect, parseAtlas } from './atlas'

describe('atlas', () => {
  it('图集声明符合约定：动作组齐全、256 帧、固定锚点', () => {
    const atlas = parseAtlas(rawAtlas)
    expect(atlas.meta.frameWidth).toBe(256)
    expect(atlas.meta.frameHeight).toBe(256)
    expect(atlas.meta.anchor).toEqual({ x: 128, y: 256 })
    expect(atlas.meta.image).toBe('pet-sheet.png')
    expect(Object.keys(atlas.animations).sort()).toEqual(
      [
        'annoyed',
        'celebrate',
        'cook',
        'drag',
        'drink',
        'eat',
        'heart',
        'idle',
        'lie',
        'listenMusic',
        'lookAround',
        'pet',
        'playGame',
        'read',
        'sleepy',
        'stretch',
        'think',
        'tidy',
        'walk',
        'wave',
        'work',
        'write',
        'yawn',
      ].sort(),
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

  it('weights 长度或取值非法时抛错，合法时原样保留', () => {
    const meta = {
      image: 'a.png',
      frameWidth: 256,
      frameHeight: 256,
      columns: 4,
      anchor: { x: 0, y: 0 },
    }
    const build = (weights: unknown): unknown => ({
      meta,
      animations: { idle: { fps: 4, loop: true, frames: [0, 1], weights } },
    })
    expect(() => parseAtlas(build([1]))).toThrow()
    expect(() => parseAtlas(build([1, 0]))).toThrow()
    expect(() => parseAtlas(build([1, 'x']))).toThrow()
    expect(parseAtlas(build([2, 3])).animations.idle.weights).toEqual([2, 3])
    expect(parseAtlas(build(undefined)).animations.idle.weights).toBeUndefined()
  })

  it('占位图集对关键姿态声明了 weights', () => {
    const atlas = parseAtlas(rawAtlas)
    expect(atlas.animations.pet.weights).toHaveLength(atlas.animations.pet.frames.length)
    expect(atlas.animations.idle.frames).toEqual([0])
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
