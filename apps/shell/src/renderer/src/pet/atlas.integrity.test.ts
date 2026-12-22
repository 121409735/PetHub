import { describe, expect, it } from 'vitest'
import { AVATAR_ACTION_CATALOG, AVATAR_ACTION_TYPES } from '@pet/plugin-sdk'
import { checkPetAtlas } from '../../../../../../scripts/check-pet-atlas.mjs'
import { listSkinIds, loadSkinMeta } from '../../../../../../scripts/pet-skin-lib.mjs'
import actionsJson from '../../../../../../assets/pet/actions.json'
import { AVATAR_ACTIONS } from '../../../shared/avatar'
import atlasJson from '../assets/avatars/builtin-atlas/pet-atlas.json'
import avatarJson from '../assets/avatars/builtin-atlas/avatar.json'

describe('内置图集完整性校验', () => {
  it('帧数、尺寸、alpha、锚点与色板全部合规', () => {
    const report = checkPetAtlas()
    expect(report.issues).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.actions).toBe(actionsJson.actions.length)
    expect(report.sheet).toMatchObject({
      width: 1024,
      height: 1792,
      frameWidth: 256,
      frameHeight: 256,
      columns: 4,
      rows: 7,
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

  it('动作目录元数据齐全，且与运行时动作词汇表一致', () => {
    const types = actionsJson.types as Record<string, string>
    const ids = actionsJson.actions.map((action) => action.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids].sort()).toEqual([...AVATAR_ACTIONS].sort())
    expect(Object.keys(avatarJson.actions).sort()).toEqual([...ids].sort())
    for (const action of actionsJson.actions) {
      expect(action.name.trim()).not.toBe('')
      expect(action.scene.trim()).not.toBe('')
      expect(action.description.trim()).not.toBe('')
      expect(types[action.type]).toBeTruthy()
    }
  })

  it('SDK 运行时动作目录与 actions.json 完全同步', () => {
    expect(AVATAR_ACTION_TYPES).toEqual(actionsJson.types)
    expect(AVATAR_ACTION_CATALOG.map((info) => info.id)).toEqual(
      actionsJson.actions.map((action) => action.id),
    )
    for (const action of actionsJson.actions) {
      const info = AVATAR_ACTION_CATALOG.find((item) => item.id === action.id)
      expect(info).toBeDefined()
      expect(info).toMatchObject({
        name: action.name,
        type: action.type,
        scene: action.scene,
        description: action.description,
        loop: action.animation.loop,
      })
      const expectedDuration = (action.animation.frames.length * 1000) / action.animation.fps
      expect(Math.abs((info?.durationMs ?? 0) - expectedDuration)).toBeLessThanOrEqual(2)
    }
  })
})

describe('职业皮肤生产源校验', () => {
  it('4 套皮肤 skin.json 合法且均为 12 色色板', () => {
    const ids = listSkinIds()
    expect(ids).toEqual(['pro-education', 'pro-medical', 'pro-office', 'pro-tech'])
    for (const id of ids) {
      const meta = loadSkinMeta(id)
      expect(meta.id).toBe(id)
      expect(meta.name.trim()).not.toBe('')
      expect(meta.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(meta.palette).toHaveLength(12)
      expect(new Set(meta.palette).size).toBe(12)
      expect(meta.palette).toContain('#2e2a5a')
      expect(meta.palette).toContain('#ffffff')
    }
  })
})
