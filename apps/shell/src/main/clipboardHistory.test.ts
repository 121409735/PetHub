import { describe, expect, it } from 'vitest'
import { CLIPBOARD_HISTORY_LIMIT, createClipboardHistory } from './clipboardHistory'

describe('createClipboardHistory', () => {
  it('按时间倒序记录，id 各不相同', () => {
    const history = createClipboardHistory()
    const first = history.record('一', 1)
    history.record('二', 2)
    const third = history.record('三', 3)

    expect(history.entries().map((entry) => entry.text)).toEqual(['三', '二', '一'])
    expect(first?.id).not.toBe(third?.id)
  })

  it('与最新条目相同不新建条目（相邻去重），空白内容忽略', () => {
    const history = createClipboardHistory()
    expect(history.record('   ', 1)).toBeNull()
    expect(history.record('a', 2)).not.toBeNull()
    expect(history.record('a', 3)).toBeNull()
    expect(history.record('b', 4)).not.toBeNull()
    expect(history.record('a', 5)).not.toBeNull()
    expect(history.entries().map((entry) => entry.text)).toEqual(['a', 'b', 'a'])
  })

  it('达到上限后淘汰最旧条目', () => {
    const history = createClipboardHistory(3)
    for (const text of ['a', 'b', 'c', 'd', 'e']) history.record(text, 1)
    expect(history.entries().map((entry) => entry.text)).toEqual(['e', 'd', 'c'])
  })

  it('默认上限为 50 条', () => {
    const history = createClipboardHistory()
    for (let i = 0; i < CLIPBOARD_HISTORY_LIMIT + 5; i += 1) history.record(`t${i}`, i)
    expect(history.entries()).toHaveLength(CLIPBOARD_HISTORY_LIMIT)
    expect(history.entries()[0].text).toBe(`t${CLIPBOARD_HISTORY_LIMIT + 4}`)
  })

  it('remove 按 id 删除，clear 清空，重复删除返回 false', () => {
    const history = createClipboardHistory()
    const a = history.record('a', 1)
    history.record('b', 2)
    expect(a).not.toBeNull()
    expect(history.remove(a!.id)).toBe(true)
    expect(history.remove(a!.id)).toBe(false)
    expect(history.entries().map((entry) => entry.text)).toEqual(['b'])
    expect(history.clear()).toBe(true)
    expect(history.clear()).toBe(false)
    expect(history.entries()).toEqual([])
  })

  it('replace 载入历史并按上限截断，且返回副本', () => {
    const history = createClipboardHistory(2)
    history.replace([
      { id: 'x', text: '一', at: 3 },
      { id: 'y', text: '二', at: 2 },
      { id: 'z', text: '三', at: 1 },
    ])
    const entries = history.entries()
    expect(entries.map((entry) => entry.id)).toEqual(['x', 'y'])
    entries[0].text = '被外部改动'
    expect(history.entries()[0].text).toBe('一')
  })
})
