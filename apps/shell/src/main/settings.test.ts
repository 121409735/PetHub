import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadSettings, parseSettings, saveMenuStyle, savePetPosition } from './settings'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pethub-settings-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('parseSettings', () => {
  it('正常配置解析出宠物位置', () => {
    expect(parseSettings('{"petPosition":{"x":120,"y":340}}')).toEqual({
      petPosition: { x: 120, y: 340 },
    })
  })

  it('损坏 JSON 或非对象回退为空配置', () => {
    expect(parseSettings('{broken')).toEqual({})
    expect(parseSettings('')).toEqual({})
    expect(parseSettings('null')).toEqual({})
    expect(parseSettings('[]')).toEqual({})
    expect(parseSettings('"text"')).toEqual({})
  })

  it('petPosition 字段类型不对时丢弃该字段，未知字段忽略', () => {
    expect(parseSettings('{"petPosition":{"x":"a","y":1},"other":1}')).toEqual({})
    expect(parseSettings('{"petPosition":{"x":1}}')).toEqual({})
    expect(parseSettings('{"petPosition":[1,2]}')).toEqual({})
    expect(parseSettings('{"petPosition":{"x":null,"y":2}}')).toEqual({})
  })

  it('menuStyle 只接受 wheel 或 vertical，非法值忽略', () => {
    expect(parseSettings('{"menuStyle":"wheel"}')).toEqual({ menuStyle: 'wheel' })
    expect(parseSettings('{"menuStyle":"vertical","petPosition":{"x":1,"y":2}}')).toEqual({
      menuStyle: 'vertical',
      petPosition: { x: 1, y: 2 },
    })
    expect(parseSettings('{"menuStyle":"radial"}')).toEqual({})
    expect(parseSettings('{"menuStyle":1}')).toEqual({})
  })
})

describe('settings 文件读写', () => {
  it('保存后可读回，坐标取整', () => {
    const file = join(makeTempDir(), 'settings.json')
    savePetPosition(file, { x: 10.6, y: 20.2 })
    expect(loadSettings(file)).toEqual({ petPosition: { x: 11, y: 20 } })
  })

  it('保存时保留文件里其它字段', () => {
    const file = join(makeTempDir(), 'settings.json')
    writeFileSync(file, JSON.stringify({ theme: 'dark', petPosition: { x: 1, y: 2 } }), 'utf8')
    savePetPosition(file, { x: 300, y: 400 })
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    expect(raw.theme).toBe('dark')
    expect(raw.petPosition).toEqual({ x: 300, y: 400 })
  })

  it('配置文件损坏时读取回退空配置，再保存后恢复可用', () => {
    const file = join(makeTempDir(), 'settings.json')
    writeFileSync(file, '{not json', 'utf8')
    expect(loadSettings(file)).toEqual({})
    savePetPosition(file, { x: 500, y: 600 })
    expect(loadSettings(file)).toEqual({ petPosition: { x: 500, y: 600 } })
  })

  it('配置文件不存在时读取为空配置', () => {
    const file = join(makeTempDir(), 'missing', 'settings.json')
    expect(loadSettings(file)).toEqual({})
  })

  it('保存菜单样式并保留宠物位置与其它字段', () => {
    const file = join(makeTempDir(), 'settings.json')
    writeFileSync(file, JSON.stringify({ theme: 'dark', petPosition: { x: 1, y: 2 } }), 'utf8')
    saveMenuStyle(file, 'vertical')
    expect(loadSettings(file)).toEqual({
      petPosition: { x: 1, y: 2 },
      menuStyle: 'vertical',
    })
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    expect(raw.theme).toBe('dark')
    savePetPosition(file, { x: 9, y: 8 })
    expect(loadSettings(file)).toEqual({
      petPosition: { x: 9, y: 8 },
      menuStyle: 'vertical',
    })
  })
})
