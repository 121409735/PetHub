import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  loadClipboardHistory,
  sanitizeClipboardEntries,
  saveClipboardHistory,
} from './clipboardHistoryStore'

let dir = ''

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pethub-clipboard-'))
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('clipboardHistoryStore', () => {
  it('文件不存在时返回空历史', async () => {
    expect(await loadClipboardHistory(join(dir, 'missing.json'))).toEqual([])
  })

  it('保存后可原样读回，损坏 JSON 返回空历史', async () => {
    const path = join(dir, 'history.json')
    await saveClipboardHistory(path, [
      { id: 'a', text: '第一段', at: 2 },
      { id: 'b', text: '第二段', at: 1 },
    ])
    expect(await loadClipboardHistory(path)).toEqual([
      { id: 'a', text: '第一段', at: 2 },
      { id: 'b', text: '第二段', at: 1 },
    ])
    const raw = JSON.parse(await readFile(path, 'utf8')) as { version: number }
    expect(raw.version).toBe(1)

    await writeFile(path, '{not json', 'utf8')
    expect(await loadClipboardHistory(path)).toEqual([])
  })

  it('sanitize 丢弃非法条目、重复 id 与空白文本，并按上限截断', () => {
    const cleaned = sanitizeClipboardEntries(
      {
        entries: [
          { id: 'a', text: 'ok', at: 1 },
          { id: 'a', text: 'dup', at: 2 },
          { id: '', text: 'no id', at: 3 },
          { id: 'b', text: '   ', at: 4 },
          { id: 'c', text: 'bad at', at: 'x' },
          { id: 'd', text: 'also ok', at: 5 },
          null,
        ],
      },
      2,
    )
    expect(cleaned.map((entry) => entry.id)).toEqual(['a', 'd'])

    expect(sanitizeClipboardEntries(null)).toEqual([])
    expect(sanitizeClipboardEntries({ entries: 'nope' })).toEqual([])
  })
})
