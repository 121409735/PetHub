import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadPluginDisabledList, parsePluginState, savePluginDisabledList } from './pluginState'

describe('pluginState', () => {
  it('解析禁用列表：过滤非法 id、去重并排序', () => {
    expect(parsePluginState('{"disabled":["b","a","b","Bad_Id",""]}')).toEqual(['a', 'b'])
  })

  it('损坏或非对象内容按空列表处理', () => {
    expect(parsePluginState('{bad json')).toEqual([])
    expect(parsePluginState('[]')).toEqual([])
    expect(parsePluginState('{"disabled":"a"}')).toEqual([])
    expect(parsePluginState('null')).toEqual([])
  })

  it('保存后可重新读回，缺失文件返回空列表', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pethub-plugin-state-'))
    try {
      const file = join(dir, 'nested', 'plugin-state.json')
      expect(loadPluginDisabledList(file)).toEqual([])
      savePluginDisabledList(file, ['zeta', 'alpha'])
      expect(loadPluginDisabledList(file)).toEqual(['alpha', 'zeta'])
      const raw = await readFile(file, 'utf8')
      expect(raw).toContain('"disabled"')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
