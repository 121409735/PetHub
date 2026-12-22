import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BUILTIN_AVATAR_ID } from '../../shared/avatar'
import { loadAvatarState, parseAvatarState, saveAvatarState } from './state'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pethub-avatar-state-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('parseAvatarState', () => {
  it('正常解析 activeId', () => {
    expect(parseAvatarState('{"activeId":"misaki"}')).toEqual({ activeId: 'misaki' })
  })

  it('损坏 JSON、非法 id、非对象均回退内置形象', () => {
    expect(parseAvatarState('{broken')).toEqual({ activeId: BUILTIN_AVATAR_ID })
    expect(parseAvatarState('')).toEqual({ activeId: BUILTIN_AVATAR_ID })
    expect(parseAvatarState('[]')).toEqual({ activeId: BUILTIN_AVATAR_ID })
    expect(parseAvatarState('{"activeId":"Bad Id"}')).toEqual({ activeId: BUILTIN_AVATAR_ID })
    expect(parseAvatarState('{"activeId":123}')).toEqual({ activeId: BUILTIN_AVATAR_ID })
    expect(parseAvatarState('{"other":1}')).toEqual({ activeId: BUILTIN_AVATAR_ID })
  })
})

describe('avatar-state.json 读写', () => {
  it('保存后可读回', () => {
    const file = join(makeTempDir(), 'avatar-state.json')
    saveAvatarState(file, { activeId: 'misaki' })
    expect(loadAvatarState(file)).toEqual({ activeId: 'misaki' })
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ activeId: 'misaki' })
  })

  it('文件缺失或损坏时回退内置', () => {
    const dir = makeTempDir()
    expect(loadAvatarState(join(dir, 'missing.json'))).toEqual({ activeId: BUILTIN_AVATAR_ID })
    const broken = join(dir, 'avatar-state.json')
    writeFileSync(broken, '{oops', 'utf8')
    expect(loadAvatarState(broken)).toEqual({ activeId: BUILTIN_AVATAR_ID })
  })
})
