import { describe, expect, it } from 'vitest'
import {
  createHttpService,
  normalizeHttpRequest,
  type FetchLike,
  type HttpService,
} from './httpService'

function okResponse(body = 'pong', init?: { status?: number; headers?: Record<string, string> }) {
  return new Response(body, {
    status: init?.status ?? 200,
    headers: init?.headers ?? { 'content-type': 'text/plain' },
  })
}

function serviceWith(
  fetchImpl: FetchLike,
  confirm: (pluginId: string, origin: string) => Promise<boolean> = async () => false,
): HttpService {
  return createHttpService({ fetchImpl, confirmDomain: confirm })
}

describe('normalizeHttpRequest', () => {
  it('字符串作为 url，默认 GET 且无超时覆盖', () => {
    const req = normalizeHttpRequest('https://example.com/a')
    expect(req.url.toString()).toBe('https://example.com/a')
    expect(req.method).toBe('GET')
    expect(req.headers).toEqual({})
    expect(req.body).toBeUndefined()
    expect(req.timeoutMs).toBeUndefined()
  })

  it('规范化 method 大小写并校验字段类型', () => {
    expect(normalizeHttpRequest({ url: 'https://example.com', method: 'post' }).method).toBe('POST')
    expect(() => normalizeHttpRequest(null)).toThrow('url 字符串或请求对象')
    expect(() => normalizeHttpRequest([])).toThrow('url 字符串或请求对象')
    expect(() => normalizeHttpRequest({ url: 'https://example.com', method: 'TRACE' })).toThrow(
      '不支持的请求方法',
    )
    expect(() => normalizeHttpRequest({ url: 'https://example.com', method: 1 })).toThrow(
      'method 必须是字符串',
    )
    expect(() => normalizeHttpRequest({ url: 'https://example.com', headers: { a: 1 } })).toThrow(
      '必须是字符串',
    )
    expect(() =>
      normalizeHttpRequest({ url: 'https://example.com', headers: { ' ': 'x' } }),
    ).toThrow('headers 名不能为空')
    expect(() => normalizeHttpRequest({ url: 'https://example.com', body: 1 })).toThrow(
      'body 必须是字符串',
    )
    expect(() => normalizeHttpRequest({ url: 'https://example.com', timeoutMs: 0 })).toThrow(
      'timeoutMs 必须是正数',
    )
  })
})

describe('createHttpService 白名单与确认流程', () => {
  it('已声明域名直接放行，不调用确认', async () => {
    let confirms = 0
    const service = serviceWith(
      async () => okResponse(),
      async () => {
        confirms += 1
        return false
      },
    )
    const res = await service.request('demo', ['https://api.example.com'], {
      url: 'https://api.example.com/zen',
    })
    expect(res.status).toBe(200)
    expect(confirms).toBe(0)
  })

  it('未声明域名首次弹确认，允许后本会话不再询问', async () => {
    const origins: string[] = []
    const service = serviceWith(
      async () => okResponse(),
      async (_pluginId, origin) => {
        origins.push(origin)
        return true
      },
    )
    await expect(service.request('demo', [], 'https://other.test/a')).resolves.toMatchObject({
      status: 200,
    })
    await expect(service.request('demo', [], 'https://other.test/b')).resolves.toMatchObject({
      status: 200,
    })
    expect(origins).toEqual(['https://other.test'])
  })

  it('拒绝后报错，且其他插件不共享已允许的会话授权', async () => {
    const service = serviceWith(
      async () => okResponse(),
      async (pluginId) => pluginId === 'good',
    )
    await expect(service.request('good', [], 'https://shared.test/')).resolves.toMatchObject({
      status: 200,
    })
    await expect(service.request('bad', [], 'https://shared.test/')).rejects.toThrow(
      '已拒绝访问域名 https://shared.test',
    )
  })

  it('确认回调抛错按拒绝处理', async () => {
    const service = serviceWith(
      async () => okResponse(),
      async () => {
        throw new Error('dialog failed')
      },
    )
    await expect(service.request('demo', [], 'https://x.test/')).rejects.toThrow('已拒绝访问域名')
  })

  it('同一未授权域名的并发请求只弹一次确认', async () => {
    let confirms = 0
    let release: (value: boolean) => void = () => {}
    const gate = new Promise<boolean>((resolve) => {
      release = resolve
    })
    const service = serviceWith(
      async () => okResponse(),
      async () => {
        confirms += 1
        return gate
      },
    )
    const first = service.request('demo', [], 'https://slow.test/a')
    const second = service.request('demo', [], 'https://slow.test/b')
    await Promise.resolve()
    release(true)
    await expect(Promise.all([first, second])).resolves.toHaveLength(2)
    expect(confirms).toBe(1)
  })
})

describe('createHttpService 请求与响应', () => {
  it('透传 method / headers / body 并映射响应', async () => {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    const service = serviceWith(async (inputUrl, init) => {
      capturedUrl = inputUrl
      capturedInit = init
      const res = new Response('created', { status: 201, statusText: 'Created' })
      res.headers.set('x-trace', 'abc')
      return res
    })

    const res = await service.request('demo', ['https://api.example.com'], {
      url: 'https://api.example.com/items',
      method: 'post',
      headers: { 'content-type': 'application/json' },
      body: '{"a":1}',
    })

    expect(capturedUrl).toBe('https://api.example.com/items')
    expect(capturedInit?.method).toBe('POST')
    expect(capturedInit?.headers).toEqual({ 'content-type': 'application/json' })
    expect(capturedInit?.body).toBe('{"a":1}')
    expect(capturedInit?.redirect).toBe('manual')
    expect(res).toEqual({
      ok: true,
      status: 201,
      statusText: 'Created',
      headers: { 'content-type': 'text/plain;charset=UTF-8', 'x-trace': 'abc' },
      body: 'created',
      url: 'https://api.example.com/items',
    })
  })

  it('4xx/5xx 照常返回响应结构', async () => {
    const service = serviceWith(async () => okResponse('nope', { status: 404 }))
    const res = await service.request(
      'demo',
      ['https://api.example.com'],
      'https://api.example.com/x',
    )
    expect(res.ok).toBe(false)
    expect(res.status).toBe(404)
    expect(res.body).toBe('nope')
  })

  it('网络错误与超时抛可读错误，超时值被钳制在 1s~60s', async () => {
    const failing = serviceWith(async () => {
      throw new Error('ECONNREFUSED')
    })
    await expect(
      failing.request('demo', ['https://api.example.com'], 'https://api.example.com/a'),
    ).rejects.toThrow('请求失败（https://api.example.com）：连接被拒绝（ECONNREFUSED）')

    const dnsFailing = serviceWith(async () => {
      const cause = Object.assign(new Error('getaddrinfo ENOTFOUND no-such-host.test'), {
        code: 'ENOTFOUND',
      })
      throw new TypeError('fetch failed', { cause })
    })
    await expect(
      dnsFailing.request('demo', ['https://api.example.com'], 'https://api.example.com/a'),
    ).rejects.toThrow('请求失败（https://api.example.com）：域名解析失败（ENOTFOUND）')

    const chromiumNetFailing = serviceWith(async () => {
      throw new TypeError('Failed to fetch: net::ERR_CERT_AUTHORITY_INVALID')
    })
    await expect(
      chromiumNetFailing.request('demo', ['https://api.example.com'], 'https://api.example.com/a'),
    ).rejects.toThrow('证书校验失败（ERR_CERT_）')

    const timeoutError = () => {
      const err = new Error('aborted')
      err.name = 'TimeoutError'
      return err
    }
    const timingOut = serviceWith(async () => {
      throw timeoutError()
    })
    await expect(
      timingOut.request('demo', ['https://api.example.com'], 'https://api.example.com/a'),
    ).rejects.toThrow('请求超时（10000ms）')
    await expect(
      timingOut.request('demo', ['https://api.example.com'], {
        url: 'https://api.example.com/a',
        timeoutMs: 50,
      }),
    ).rejects.toThrow('请求超时（1000ms）')
    await expect(
      timingOut.request('demo', ['https://api.example.com'], {
        url: 'https://api.example.com/a',
        timeoutMs: 999999,
      }),
    ).rejects.toThrow('请求超时（60000ms）')
  })

  it('重定向逐跳校验，跳到未授权域名时拒绝且不发起第二跳', async () => {
    const calls: string[] = []
    let confirms = 0
    const service = serviceWith(
      async (url) => {
        calls.push(url)
        if (url === 'https://api.example.com/redirect') {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://evil.test/landing' },
          })
        }
        return okResponse('moved')
      },
      async () => {
        confirms += 1
        return false
      },
    )
    await expect(
      service.request('demo', ['https://api.example.com'], 'https://api.example.com/redirect'),
    ).rejects.toThrow('域名未授权：https://evil.test')
    expect(calls).toEqual(['https://api.example.com/redirect'])
    expect(confirms).toBe(0)
  })

  it('响应体超过 2MB 时截断并标记 truncated', async () => {
    const big = 'x'.repeat(2 * 1024 * 1024 + 128)
    const service = serviceWith(async () => okResponse(big))
    const res = await service.request(
      'demo',
      ['https://api.example.com'],
      'https://api.example.com/big',
    )
    expect(res.truncated).toBe(true)
    expect(res.body.endsWith('（响应体超过 2MB，已截断）')).toBe(true)
    expect(res.body.length).toBeLessThan(big.length)
  })

  it('network.any 能力直接放行任意域名，不触发确认', async () => {
    let confirms = 0
    const service = serviceWith(
      async () => okResponse(),
      async () => {
        confirms += 1
        return false
      },
    )
    await expect(
      service.request('tool', ['network.any'], 'https://any.test/path'),
    ).resolves.toMatchObject({ status: 200 })
    expect(confirms).toBe(0)
  })

  it('重定向到已声明域名时逐跳跟随，并返回最终地址', async () => {
    const calls: string[] = []
    const service = serviceWith(async (url) => {
      calls.push(url)
      if (url === 'https://api.example.com/old') {
        return new Response(null, {
          status: 301,
          headers: { location: 'https://api.example.com/new' },
        })
      }
      return okResponse('moved')
    })
    const res = await service.request(
      'demo',
      ['https://api.example.com'],
      'https://api.example.com/old',
    )
    expect(calls).toEqual(['https://api.example.com/old', 'https://api.example.com/new'])
    expect(res.url).toBe('https://api.example.com/new')
    expect(res.body).toBe('moved')
  })
})
