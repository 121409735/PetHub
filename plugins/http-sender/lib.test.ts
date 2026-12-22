import { describe, expect, it } from 'vitest'
import {
  MAX_BODY_DISPLAY,
  MAX_CHAIN_STEPS,
  buildChainStepRequest,
  buildRequest,
  chainSnapshot,
  cleanErrorMessage,
  emptyChain,
  emptyChainStep,
  emptyForm,
  formatBytes,
  formatResponseBody,
  formatElapsed,
  formSnapshot,
  interpolateTemplate,
  makeStepContext,
  parseHeaderRows,
  prettyJson,
  readJsonPath,
  sanitizeSavedChain,
  sanitizeSavedForm,
  statusKind,
  truncateBody,
  type ChainContext,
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

describe('http-sender JSON 美化', () => {
  it('合法 JSON 缩进美化，非法 JSON 给出错误', () => {
    expect(prettyJson('{"a":1,"b":[2,3]}')).toEqual({
      ok: true,
      text: '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}',
    })
    expect(prettyJson('  ')).toEqual({ ok: false, error: '内容为空' })
    const bad = prettyJson('{oops')
    expect(bad.ok).toBe(false)
  })

  it('响应体只在是 JSON 对象/数组时格式化，其他原样返回', () => {
    expect(formatResponseBody('{"x":1}')).toEqual({ text: '{\n  "x": 1\n}', json: true })
    expect(formatResponseBody('plain text')).toEqual({ text: 'plain text', json: false })
    expect(formatResponseBody('')).toEqual({ text: '', json: false })
    expect(formatResponseBody('123')).toEqual({ text: '123', json: false })
    expect(formatResponseBody('{bad')).toEqual({ text: '{bad', json: false })
  })
})

describe('http-sender 链式请求变量', () => {
  it('readJsonPath 支持点路径、数组下标与引号键，错误信息具体', () => {
    const data = { data: { token: 't-1', list: [{ id: 7 }, { id: 9 }], 'a.b': 'dot' } }
    expect(readJsonPath(data, 'data.token')).toEqual({ ok: true, value: 't-1' })
    expect(readJsonPath(data, 'data.list[1].id')).toEqual({ ok: true, value: 9 })
    expect(readJsonPath(data, 'data["a.b"]')).toEqual({ ok: true, value: 'dot' })
    expect(readJsonPath(data, 'data.missing')).toMatchObject({ ok: false })
    expect(readJsonPath(data, 'data.list[5]')).toMatchObject({ ok: false })
    expect(readJsonPath(data, 'data.list.id')).toMatchObject({ ok: false })
    expect(readJsonPath(data, 'data.list[')).toMatchObject({ ok: false })
    expect(readJsonPath(data, 'data.list[abc]')).toMatchObject({ ok: false })
  })

  it('interpolateTemplate 支持步骤路径、原始响应体与 prev 别名', () => {
    const context: ChainContext = {
      login: {
        status: 200,
        body: '{"data":{"token":"abc","n":3,"nil":null}}',
        json: { data: { token: 'abc', n: 3, nil: null } },
      },
      text: { status: 200, body: 'hello' },
    }
    context.prev = context.login
    expect(
      interpolateTemplate('https://a.test/{{login.data.token}}?n={{prev.data.n}}', context),
    ).toEqual({
      ok: true,
      text: 'https://a.test/abc?n=3',
    })
    expect(interpolateTemplate('raw={{text}}', context)).toEqual({ ok: true, text: 'raw=hello' })
    expect(interpolateTemplate('x={{login.data.nil}}', context)).toEqual({ ok: true, text: 'x=' })
    expect(interpolateTemplate('{{unknown.x}}', context)).toMatchObject({ ok: false })
    expect(interpolateTemplate('{{text.a}}', context)).toMatchObject({ ok: false })
    expect(interpolateTemplate('{{login.data.missing}}', context)).toMatchObject({ ok: false })
  })

  it('buildChainStepRequest 替换地址/header/body 并校验步骤名与超时', () => {
    const context: ChainContext = {
      login: {
        status: 200,
        body: '{"data":{"token":"abc"}}',
        json: { data: { token: 'abc' } },
      },
    }
    const step = {
      id: 1,
      name: 'profile',
      method: 'POST',
      url: 'https://a.test/users/{{login.data.token}}',
      headers: [row('Authorization', 'Bearer {{login.data.token}}')],
      body: '{"token":"{{login.data.token}}"}',
    }
    const built = buildChainStepRequest(step, 0, context, '5000')
    expect(built.ok).toBe(true)
    if (built.ok) {
      expect(built.request).toMatchObject({
        url: 'https://a.test/users/abc',
        method: 'POST',
        body: '{"token":"abc"}',
        headers: { Authorization: 'Bearer abc' },
        timeoutMs: 5000,
      })
    }

    expect(buildChainStepRequest({ ...step, name: 'prev' }, 0, context, '5000')).toMatchObject({
      ok: false,
    })
    expect(buildChainStepRequest({ ...step, name: 'a b' }, 0, context, '5000')).toMatchObject({
      ok: false,
    })
    expect(buildChainStepRequest({ ...step, url: '   ' }, 0, context, '5000')).toMatchObject({
      ok: false,
    })
    expect(buildChainStepRequest(step, 0, context, '0')).toMatchObject({ ok: false })
    // 空名称回退为 stepN
    const unnamed = buildChainStepRequest({ ...step, name: '  ' }, 2, context, '5000')
    expect(unnamed.ok).toBe(true)
  })

  it('链式表单快照可恢复，脏数据被清洗', () => {
    const chain = emptyChain()
    chain.steps = [
      {
        ...emptyChainStep(0),
        name: 'login',
        method: 'POST',
        url: 'https://a.test/login',
        body: '{}',
      },
      { ...emptyChainStep(1), name: 'profile', headers: [row('Authorization', 'Bearer x')] },
    ]
    chain.timeoutMs = '3000'
    chain.stopOnError = false
    const restored = sanitizeSavedChain(chainSnapshot(chain))
    expect(restored?.steps.map((step) => [step.name, step.method, step.url])).toEqual([
      ['login', 'POST', 'https://a.test/login'],
      ['profile', 'GET', ''],
    ])
    expect(restored?.steps[1]?.headers.map((item) => [item.name, item.value])).toEqual([
      ['Authorization', 'Bearer x'],
    ])
    expect(restored?.timeoutMs).toBe('3000')
    expect(restored?.stopOnError).toBe(false)

    expect(sanitizeSavedChain('nope')).toBeNull()
    expect(sanitizeSavedChain({ steps: [] })).toBeNull()
    const dirty = sanitizeSavedChain({
      steps: [
        null,
        { name: 1, method: 'TRACE', url: 2, headers: [{ name: 'ok', value: '1' }, null] },
        ...Array.from({ length: 20 }, () => ({ name: 'dup' })),
      ],
      timeoutMs: 5,
      stopOnError: 'yes',
    })
    // 前 12 条里有一条 null 被丢弃，所以剩 11 步
    expect(dirty?.steps.length).toBe(MAX_CHAIN_STEPS - 1)
    expect(dirty?.steps[0]).toMatchObject({ name: 'step1', method: 'GET', url: '' })
    expect(dirty?.stopOnError).toBe(true)
  })

  it('makeStepContext 解析 JSON 响应并保留原始 body/headers/status', () => {
    const ctx = makeStepContext({
      status: 201,
      body: '{"id":5}',
      headers: { 'content-type': 'application/json' },
    })
    expect(ctx).toEqual({
      status: 201,
      body: '{"id":5}',
      headers: { 'content-type': 'application/json' },
      json: { id: 5 },
    })
    expect(makeStepContext({ status: 200, body: 'plain' }).json).toBeUndefined()
  })
})
