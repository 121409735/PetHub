import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PANEL_SIZE } from '../shared/ipc'
import {
  clampPanelSize,
  clampPanelZoom,
  loadPanelSizes,
  panelSizeKey,
  parsePanelSizes,
  resolvePanelSize,
  savePanelSize,
} from './panelSizes'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('panelSizes 钳制与缩放', () => {
  it('尺寸被钳在最小/最大之间并取整', () => {
    expect(clampPanelSize({ width: 100, height: 100 })).toEqual({ width: 360, height: 260 })
    expect(clampPanelSize({ width: 2000, height: 2000 })).toEqual({ width: 720, height: 900 })
    expect(clampPanelSize({ width: 480.6, height: 500.2 })).toEqual({ width: 481, height: 500 })
  })

  it('缩放因子限制在 0.8~1.5 并保留两位小数', () => {
    expect(clampPanelZoom(1, -1)).toBe(0.8)
    expect(clampPanelZoom(1, 1)).toBe(1.5)
    expect(clampPanelZoom(1, 0.1)).toBe(1.1)
    expect(clampPanelZoom(1.48, 0.1)).toBe(1.5)
    expect(clampPanelZoom(1, Number.NaN)).toBe(1)
  })

  it('优先级：记忆尺寸 > 插件声明 > 默认', () => {
    expect(resolvePanelSize(undefined, undefined)).toEqual(PANEL_SIZE)
    expect(resolvePanelSize({ width: 520, height: 600 }, undefined)).toEqual({
      width: 520,
      height: 600,
    })
    expect(resolvePanelSize({ width: 520 }, undefined)).toEqual({ width: 520, height: 420 })
    expect(resolvePanelSize({ width: 520, height: 600 }, { width: 480, height: 500 })).toEqual({
      width: 480,
      height: 500,
    })
    expect(resolvePanelSize({ width: 9999, height: 10 }, undefined)).toEqual({
      width: 720,
      height: 260,
    })
  })
})

describe('panelSizes 持久化', () => {
  it('脏数据被丢弃或钳制', () => {
    expect(parsePanelSizes('not json')).toEqual({})
    expect(parsePanelSizes('[]')).toEqual({})
    expect(
      parsePanelSizes(
        JSON.stringify({
          'a:main': { width: 500, height: 600 },
          'b:main': { width: -5, height: 300 },
          'c:main': null,
          'd:main': { width: '500', height: 600 },
          'e:main': { width: 9999, height: 9999 },
        }),
      ),
    ).toEqual({
      'a:main': { width: 500, height: 600 },
      'e:main': { width: 720, height: 900 },
    })
  })

  it('按 key 合并写盘并可读回', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pethub-panel-sizes-'))
    dirs.push(dir)
    const file = join(dir, 'panel-sizes.json')

    savePanelSize(file, panelSizeKey('http-sender', 'main'), { width: 500, height: 640 })
    savePanelSize(file, panelSizeKey('json-pretty', 'main'), { width: 100, height: 100 })

    expect(loadPanelSizes(file)).toEqual({
      'http-sender:main': { width: 500, height: 640 },
      'json-pretty:main': { width: 360, height: 260 },
    })
    expect(loadPanelSizes(join(dir, 'missing.json'))).toEqual({})
  })
})
