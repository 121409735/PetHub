import { describe, expect, it } from 'vitest'
import type { ClipboardEntry } from '@pet/plugin-sdk'
import { DEFAULT_HOTKEY, filterEntries, formatEntryTime, normalizeHotkey, previewText } from './lib'

function entry(id: string, text: string, at = 0): ClipboardEntry {
  return { id, text, at }
}

describe('clipboard-history 列表逻辑', () => {
  it('previewText 折叠空白并截断长文本', () => {
    expect(previewText('hello\n\n  world\t!')).toBe('hello world !')
    expect(previewText('   ')).toBe('（空白内容）')
    const long = 'x'.repeat(100)
    expect(previewText(long)).toBe(`${'x'.repeat(80)}…`)
  })

  it('filterEntries 大小写不敏感，空关键词返回全部', () => {
    const entries = [entry('1', 'Hello World'), entry('2', '剪贴板历史'), entry('3', 'hello again')]
    expect(filterEntries(entries, '').map((item) => item.id)).toEqual(['1', '2', '3'])
    expect(filterEntries(entries, 'HELLO').map((item) => item.id)).toEqual(['1', '3'])
    expect(filterEntries(entries, '历史').map((item) => item.id)).toEqual(['2'])
    expect(filterEntries(entries, 'nope')).toEqual([])
  })

  it('formatEntryTime 输出 HH:MM:SS，非法时间返回空串', () => {
    const at = new Date(2026, 0, 2, 3, 4, 5).getTime()
    expect(formatEntryTime(at)).toBe('03:04:05')
    expect(formatEntryTime(Number.NaN)).toBe('')
  })

  it('normalizeHotkey 空值回退默认快捷键', () => {
    expect(normalizeHotkey(undefined)).toBe(DEFAULT_HOTKEY)
    expect(normalizeHotkey('   ')).toBe(DEFAULT_HOTKEY)
    expect(normalizeHotkey('  Alt+Q ')).toBe('Alt+Q')
  })
})
