import { describe, expect, it } from 'vitest'
import { checkPetAtlas } from '../../../../../../scripts/check-pet-atlas.mjs'
import atlasJson from '../assets/avatars/builtin-atlas/pet-atlas.json'
import avatarJson from '../assets/avatars/builtin-atlas/avatar.json'

describe('内置图集完整性校验', () => {
  it('帧数、尺寸、alpha、锚点与色板全部合规', () => {
    const report = checkPetAtlas()
    expect(report.issues).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.sheet).toMatchObject({
      width: 1024,
      height: 1024,
      frameWidth: 256,
      frameHeight: 256,
      columns: 4,
    })
    expect(report.colors).toBeLessThanOrEqual(12)
    expect(report.framesUsed).toContain(1)
  })

  it('walk 动画已注册且清单映射到同名动画', () => {
    expect(atlasJson.animations.walk).toMatchObject({ loop: true, frames: [1, 2] })
    expect(avatarJson.actions).toMatchObject({ walk: 'walk' })
  })

  it('图集动画与清单映射一一对应，没有闲置动画', () => {
    const mapped = new Set<string>(Object.values(avatarJson.actions))
    for (const name of Object.keys(atlasJson.animations)) {
      expect(mapped.has(name)).toBe(true)
    }
    for (const target of mapped) {
      expect(Object.keys(atlasJson.animations)).toContain(target)
    }
  })
})
