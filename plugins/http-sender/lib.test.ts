import { describe, expect, it } from 'vitest'
import {
  MAX_BODY_DISPLAY,
  buildRequest,
  cleanErrorMessage,
  emptyForm,
  formatBytes,
  formatElapsed,
  formSnapshot,
  parseHeaderRows,
  sanitizeSavedForm,
  statusKind,
  truncateBody,
  type HeaderRow,
} from './lib'

const row = (name: string, value: string, id = 0): HeaderRow => ({ id, name, value })

describe('http-sender 表单序列化', () => {
  it('header 行跳过全空、拒绝空名与非法名、同名后者覆盖', () => {
    expect(parseHeaderRows([row('', ''), row(' X-Test ', ' 1 ')])).toEqual({
      ok: true,
      headers: { 'X-Test': '1' },
    })
    expect(parseHeaderRows([row('', 'orphan')])).toEqual({
      ok: false,
      error: '有 header 只填了值没填名',
    })
    expect(parseHeaderRows([row('bad name', '1')]).ok).toBe(false)
    expect(parseHeaderRows([row('X-A', '1'), row('X-A', '2')])).toEqual({
      ok: true,
      headers: { 'X-A': '2' },
    })
  })

  it('buildRequest 校验地址与超时，GET/HEAD 不带 body', () => {
    const base = emptyForm()
    expect(buildRequest({ ...base, url: '  ' })).toEqual({ ok: false, error: '先填请求地址' })
    expect(buildRequest({ ...base, url: 'https://a.test', timeoutMs: '0' })).toEqual({
      ok: false,
      error: '超时必须是正数毫秒',
    })

    const get = buildRequest({ ...base, url: 'https://a.test/x', body: 'ignored' })
    expect(get.ok).toBe(true)
    if (get.ok) {
      expect(get.request.method).toBe('GET')
      expect(get.request.body).toBeUndefined()
      expect(get.request.timeoutMs).toBe(10_000)
    }

    const post = buildRequest({
      ...base,
      method: 'POST',
      url: 'https://a.test/x',
      body: '{"a":1}',
      headers: [row('Content-Type', 'application/json')],
      timeoutMs: '3000',
    })
    expect(post.ok).toBe(true)
    if (post.ok) {
      expect(post.request).toMatchObject({
        method: 'POST',
        body: '{"a":1}',
        timeoutMs: 3000,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  })

  it('大响应按上限截断并给出总长', () => {
    const small = truncateBody('hello')
    expect(small).toEqual({ text: 'hello', truncated: false, total: 5 })

    const huge = 'x'.repeat(MAX_BODY_DISPLAY + 10)
    const cut = truncateBody(huge)
    expect(cut.truncated).toBe(true)
    expect(cut.text.length).toBe(MAX_BODY_DISPLAY)
    expect(cut.total).toBe(MAX_BODY_DISPLAY + 10)
  })
})

describe('http-sender 展示辅助', () => {
  it('状态码分类与字节/耗时格式化', () => {
    expect(statusKind(204)).toBe('ok')
    expect(statusKind(302)).toBe('redirect')
    expect(statusKind(404)).toBe('client')
    expect(statusKind(500)).toBe('server')
    expect(statusKind(0)).toBe('server')

    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(formatElapsed(87)).toBe('87 ms')
    expect(formatElapsed(1500)).toBe('1.50 s')

    expect(
      cleanErrorMessage(
        "Error invoking remote method 'pet:panel-http-request': Error: 请求失败（http://a）：连接被拒绝（ECONNREFUSED）",
      ),
    ).toBe('请求失败（http://a）：连接被拒绝（ECONNREFUSED）')
    expect(cleanErrorMessage('TypeError: boom')).toBe('boom')
    expect(cleanErrorMessage('普通消息')).toBe('普通消息')
  })
})

describe('http-sender 历史填写', () => {
  it('保存快照可完整恢复', () => {
    const form = {
      ...emptyForm(),
      method: 'POST',
      url: 'https://a.test',
      body: '{"x":1}',
      headers: [row('A', '1'), row('B', '2')],
      timeoutMs: '2500',
      remember: false,
    }
    const restored = sanitizeSavedForm(formSnapshot(form))
    expect(restored).toMatchObject({
      method: 'POST',
      url: 'https://a.test',
      body: '{"x":1}',
      timeoutMs: '2500',
      remember: false,
    })
    expect(restored?.headers.map((item) => [item.name, item.value])).toEqual([
      ['A', '1'],
      ['B', '2'],
    ])
  })

  it('脏数据被清洗：非法方法回 GET、坏 header 行丢弃、行数封顶 20', () => {
    expect(sanitizeSavedForm('nope')).toBeNull()
    const restored = sanitizeSavedForm({
      method: 'TRACE',
      url: 42,
      headers: [
        { name: 'ok', value: '1' },
        { name: 1, value: 'bad' },
        null,
        ...Array.from({ length: 30 }, (_, index) => ({ name: `h${index}`, value: 'v' })),
      ],
      remember: 'yes',
    })
    expect(restored?.method).toBe('GET')
    expect(restored?.url).toBe('')
    expect(restored?.remember).toBe(true)
    expect(restored?.headers.length).toBe(20)
    expect(restored?.headers[0].name).toBe('ok')
  })
})
