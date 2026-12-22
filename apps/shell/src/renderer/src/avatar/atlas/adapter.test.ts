import { describe, expect, it } from 'vitest'
import { parseAvatarManifest } from '../../../../shared/avatar'
import type { PetAtlas } from '../../pet/atlas'
import { resolveAtlasAnimation } from './adapter'

function manifestWith(actions: Record<string, string>) {
  const parsed = parseAvatarManifest({
    schemaVersion: 1,
    id: 'test',
    name: '测试',
    version: '1.0.0',
    renderer: 'atlas',
    size: { width: 128, height: 128 },
    actions,
  })
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.manifest
}

const atlas: PetAtlas = {
  meta: {
    image: 'sheet.png',
    frameWidth: 16,
    frameHeight: 16,
    columns: 4,
    anchor: { x: 8, y: 16 },
  },
  animations: {
    idle: { fps: 4, loop: true, frames: [0] },
    pet: { fps: 2, loop: false, frames: [0, 1] },
    drag: { fps: 2, loop: true, frames: [0] },
  },
}

describe('resolveAtlasAnimation', () => {
  it('语义同名命中图集动画', () => {
    expect(resolveAtlasAnimation(atlas, manifestWith({}), 'pet')).toBe('pet')
    expect(resolveAtlasAnimation(atlas, manifestWith({}), 'idle')).toBe('idle')
  })

  it('actions 映射改名后按映射取', () => {
    const manifest = manifestWith({ pet: 'drag' })
    expect(resolveAtlasAnimation(atlas, manifest, 'pet')).toBe('drag')
  })

  it('未映射的非循环语义回 idle', () => {
    const manifest = manifestWith({})
    expect(resolveAtlasAnimation(atlas, manifest, 'annoyed')).toBe('idle')
    expect(resolveAtlasAnimation(atlas, manifest, 'sleepy')).toBe('idle')
    expect(resolveAtlasAnimation(atlas, manifest, 'stretch')).toBe('idle')
  })

  it('循环语义缺失时返回 null（保持上一动作）', () => {
    const manifest = manifestWith({})
    expect(resolveAtlasAnimation(atlas, manifest, 'drag')).toBe('drag')
    expect(resolveAtlasAnimation(atlas, manifest, 'work')).toBeNull()
    expect(resolveAtlasAnimation(atlas, manifest, 'lie')).toBeNull()
    const noDrag: PetAtlas = {
      ...atlas,
      animations: { idle: atlas.animations.idle, pet: atlas.animations.pet },
    }
    expect(resolveAtlasAnimation(noDrag, manifest, 'drag')).toBeNull()
    expect(resolveAtlasAnimation(noDrag, manifest, 'walk')).toBeNull()
  })
})
