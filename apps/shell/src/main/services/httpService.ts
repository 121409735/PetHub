import type { HttpResponse } from '@pet/plugin-sdk'
import { isHostAllowed, normalizeRequestUrl } from './httpPolicy'

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
const DEFAULT_TIMEOUT_MS = 10_000
const MIN_TIMEOUT_MS = 1_000
const MAX_TIMEOUT_MS = 60_000
const MAX_REDIRECTS = 5
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308
}

async function readBodyLimited(res: Response): Promise<{ text: string; truncated: boolean }> {
  if (res.body === null) return { text: '', truncated: false }
  const reader = res.body.getReader()
  const chunks: Buffer[] = []
  let total = 0
  let truncated = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value === undefined) continue
    const remaining = MAX_RESPONSE_BYTES - total
    if (value.byteLength > remaining) {
      if (remaining > 0) {
        chunks.push(Buffer.from(value.subarray(0, remaining)))
      }
      truncated = true
      try {
        await reader.cancel()
      } catch {
        // 取消流失败不影响已读内容
      }
      break
    }
    chunks.push(Buffer.from(value))
    total += value.byteLength
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return { text, truncated }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface NormalizedHttpRequest {
  url: URL
  method: string
  headers: Record<string, string>
  body: string | undefined
  timeoutMs: number | undefined
}

export interface HttpServiceOptions {
  fetchImpl: FetchLike
  confirmDomain(pluginId: string, origin: string): Promise<boolean>
  defaultTimeoutMs?: number
  maxTimeoutMs?: number
}

export interface HttpService {
  request(pluginId: string, permissions: readonly string[], raw: unknown): Promise<HttpResponse>
}

function isAbortError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name
  return name === 'TimeoutError' || name === 'AbortError'
}

const NETWORK_ERROR_HINTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED/i, '域名解析失败'],
  [/ECONNREFUSED|ERR_CONNECTION_REFUSED/i, '连接被拒绝'],
  [/ECONNRESET|ERR_CONNECTION_RESET/i, '连接被重置'],
  [/ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|ERR_TIMED_OUT|ERR_CONNECTION_TIMED_OUT/i, '建立连接超时'],
  [/EHOSTUNREACH|ENETUNREACH|ERR_ADDRESS_UNREACHABLE|ERR_INTERNET_DISCONNECTED/i, '网络不可达'],
  [/ERR_CERT_|CERT_/i, '证书校验失败'],
]

/** 把 fetch 抛出的底层网络错误归成可读中文，保留原始码供排查。 */
export function describeNetworkError(err: unknown): string {
  const cause = (err as { cause?: unknown } | null)?.cause
  const code = (cause as { code?: unknown } | null)?.code
  const causeMessage = cause instanceof Error ? cause.message : ''
  const errMessage = err instanceof Error ? err.message : String(err)
  const haystack = [typeof code === 'string' ? code : '', causeMessage, errMessage].join(' ').trim()
  for (const [pattern, label] of NETWORK_ERROR_HINTS) {
    const match = haystack.match(pattern)
    if (match !== null) return `${label}（${match[0]}）`
  }
  return causeMessage !== '' ? causeMessage : errMessage
}

function normalizeHeaders(raw: unknown): Record<string, string> {
  if (raw === undefined) return {}
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('pet.http.request 的 headers 必须是字符串键值对象')
  }
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (key.trim() === '') throw new Error('pet.http.request 的 headers 名不能为空')
    if (typeof value !== 'string') {
      throw new Error(`pet.http.request 的 header「${key}」必须是字符串`)
    }
    headers[key] = value
  }
  return headers
}

export function normalizeHttpRequest(raw: unknown): NormalizedHttpRequest {
  let candidate: Record<string, unknown>
  if (typeof raw === 'string') {
    candidate = { url: raw }
  } else if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    candidate = raw as Record<string, unknown>
  } else {
    throw new Error('pet.http.request 参数必须是 url 字符串或请求对象')
  }

  const url = normalizeRequestUrl(candidate.url)

  let method = 'GET'
  if (candidate.method !== undefined) {
    if (typeof candidate.method !== 'string') {
      throw new Error('pet.http.request 的 method 必须是字符串')
    }
    const upper = candidate.method.trim().toUpperCase()
    if (!(HTTP_METHODS as readonly string[]).includes(upper)) {
      throw new Error(`不支持的请求方法：${candidate.method}`)
    }
    method = upper
  }

  const headers = normalizeHeaders(candidate.headers)

  let body: string | undefined
  if (candidate.body !== undefined) {
    if (typeof candidate.body !== 'string') {
      throw new Error('pet.http.request 的 body 必须是字符串')
    }
    body = candidate.body
  }

  let timeoutMs: number | undefined
  if (candidate.timeoutMs !== undefined) {
    if (
      typeof candidate.timeoutMs !== 'number' ||
      !Number.isFinite(candidate.timeoutMs) ||
      candidate.timeoutMs <= 0
    ) {
      throw new Error('pet.http.request 的 timeoutMs 必须是正数')
    }
    timeoutMs = candidate.timeoutMs
  }

  return { url, method, headers, body, timeoutMs }
}

export function createHttpService(options: HttpServiceOptions): HttpService {
  const defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxTimeoutMs = options.maxTimeoutMs ?? MAX_TIMEOUT_MS
  const grants = new Set<string>()
  const pendingConfirms = new Map<string, Promise<boolean>>()

  const grantKey = (pluginId: string, origin: string): string => `${pluginId}\u0000${origin}`

  async function confirmOnce(pluginId: string, origin: string): Promise<boolean> {
    const key = grantKey(pluginId, origin)
    let pending = pendingConfirms.get(key)
    if (pending === undefined) {
      pending = options
        .confirmDomain(pluginId, origin)
        .catch(() => false)
        .finally(() => {
          pendingConfirms.delete(key)
        })
      pendingConfirms.set(key, pending)
    }
    const allowed = await pending
    if (allowed) grants.add(key)
    return allowed
  }

  function ensureAllowed(pluginId: string, permissions: readonly string[], url: URL): void {
    if (isHostAllowed(url, permissions)) return
    if (grants.has(grantKey(pluginId, url.origin))) return
    throw new Error(`域名未授权：${url.origin}`)
  }

  return {
    async request(pluginId, permissions, raw) {
      const req = normalizeHttpRequest(raw)
      const timeoutMs = Math.min(
        maxTimeoutMs,
        Math.max(MIN_TIMEOUT_MS, Math.floor(req.timeoutMs ?? defaultTimeoutMs)),
      )
      const origin = req.url.origin

      if (!isHostAllowed(req.url, permissions)) {
        const key = grantKey(pluginId, origin)
        if (!grants.has(key)) {
          const allowed = await confirmOnce(pluginId, origin)
          if (!allowed) throw new Error(`已拒绝访问域名 ${origin}`)
        }
      }

      const signal = AbortSignal.timeout(timeoutMs)
      let currentUrl = req.url
      let method = req.method
      let body = req.body
      let res: Response
      let hops = 0
      for (;;) {
        try {
          res = await options.fetchImpl(currentUrl.toString(), {
            method,
            headers: req.headers,
            body,
            signal,
            redirect: 'manual',
          })
        } catch (err) {
          if (isAbortError(err)) {
            throw new Error(`请求超时（${timeoutMs}ms）：${origin}`, { cause: err })
          }
          throw new Error(`请求失败（${origin}）：${describeNetworkError(err)}`, { cause: err })
        }
        if (!isRedirectStatus(res.status)) break
        const location = res.headers.get('location')
        if (location === null || location.trim() === '') break
        if (hops >= MAX_REDIRECTS) {
          throw new Error(`重定向次数过多（超过 ${MAX_REDIRECTS} 次）：${origin}`)
        }
        hops += 1
        let nextUrl: URL
        try {
          nextUrl = new URL(location, currentUrl)
        } catch {
          throw new Error(`无效的重定向地址：${location}`)
        }
        if (nextUrl.protocol !== 'http:' && nextUrl.protocol !== 'https:') {
          throw new Error(`请求被重定向到不支持的协议：${nextUrl.protocol}`)
        }
        ensureAllowed(pluginId, permissions, nextUrl)
        try {
          await res.body?.cancel()
        } catch {
          // 丢弃重定向响应体失败不影响后续请求
        }
        if (
          res.status === 303 ||
          ((res.status === 301 || res.status === 302) && method === 'POST')
        ) {
          method = 'GET'
          body = undefined
        }
        currentUrl = nextUrl
      }

      let text: string
      let truncated: boolean
      try {
        const read = await readBodyLimited(res)
        text = read.text
        truncated = read.truncated
      } catch (err) {
        if (isAbortError(err)) {
          throw new Error(`请求超时（${timeoutMs}ms）：${origin}`, { cause: err })
        }
        throw new Error(`读取响应失败（${origin}）：${describeNetworkError(err)}`, { cause: err })
      }
      if (truncated) text += '\n…（响应体超过 2MB，已截断）'

      const headers: Record<string, string> = {}
      res.headers.forEach((value, key) => {
        headers[key] = value
      })
      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        headers,
        body: text,
        url: currentUrl.toString(),
        ...(truncated ? { truncated: true } : {}),
      }
    },
  }
}
