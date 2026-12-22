import { describe, expect, it } from 'vitest'
import { createClipboardHistory } from '../clipboardHistory'
import { createClipboardService } from './clipboard'

function setup(initial = '') {
  let osText = initial
  const history = createClipboardHistory(5)
  const changes: string[] = []
  const saves: number[] = []
  const service = createClipboardService({
    history,
    read: () => Promise.resolve(osText),
    write: (text) => {
      osText = text
      return Promise.resolve()
    },
    initialText: osText,
    onChange: (entry) => changes.push(entry.text),
    persist: (entries) => saves.push(entries.length),
    now: () => 1700000000000,
  })
  return {
    history,
    service,
    changes,
    saves,
    setOsText(text: string) {
      osText = text
    },
    get osText() {
      return osText
    },
  }
}

describe('createClipboardService', () => {
  it('轮询检测到外部复制时记录历史并广播一次', async () => {
    const ctx = setup('初始')
    expect(await ctx.service.poll()).toBeNull()

    ctx.setOsText('外部复制')
    const entry = await ctx.service.poll()
    expect(entry?.text).toBe('外部复制')
    expect(ctx.changes).toEqual(['外部复制'])
    expect(ctx.history.entries().map((item) => item.text)).toEqual(['外部复制'])
    expect(ctx.saves).toEqual([1])

    expect(await ctx.service.poll()).toBeNull()
    expect(ctx.changes).toHaveLength(1)
  })

  it('插件自身写入不产生历史条目，轮询也不回灌', async () => {
    const ctx = setup()
    ctx.setOsText('外部 A')
    await ctx.service.poll()

    await ctx.service.writeText('自身回贴')
    expect(ctx.history.entries().map((item) => item.text)).toEqual(['外部 A'])
    expect(await ctx.service.poll()).toBeNull()
    expect(ctx.changes).toEqual(['外部 A'])
    expect(ctx.osText).toBe('自身回贴')
  })

  it('相邻重复内容不重复记录，空内容忽略', async () => {
    const ctx = setup()
    ctx.setOsText('same')
    await ctx.service.poll()
    ctx.setOsText('other')
    await ctx.service.poll()
    ctx.setOsText('same')
    await ctx.service.poll()
    ctx.setOsText('same')
    expect(await ctx.service.poll()).toBeNull()

    ctx.setOsText('   ')
    expect(await ctx.service.poll()).toBeNull()
    expect(ctx.history.entries().map((item) => item.text)).toEqual(['same', 'other', 'same'])
  })

  it('remove / clear 会同步落盘，非法 id 抛错', async () => {
    const ctx = setup()
    ctx.setOsText('a')
    const entry = await ctx.service.poll()
    await ctx.service.remove(entry!.id)
    expect(ctx.history.entries()).toEqual([])
    expect(ctx.saves.at(-1)).toBe(0)

    await expect(ctx.service.remove('')).rejects.toThrow('需要条目 id')

    ctx.setOsText('b')
    await ctx.service.poll()
    await ctx.service.clear()
    expect(ctx.history.entries()).toEqual([])
  })
})
