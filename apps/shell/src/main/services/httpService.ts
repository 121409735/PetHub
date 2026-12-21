import type { HttpResponse } from '@pet/plugin-sdk'
import { isHostAllowed, normalizeRequestUrl } from './httpPolicy'

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
const DEFAULT_TIMEOUT_MS = 10_000
const MIN_TIMEOUT_MS = 1_000
const MAX_TIMEOUT_MS = 60_000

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

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function isAbortError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name
  return name === 'TimeoutError' || name === 'AbortError'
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

      const target = req.url.toString()
      let res: Response
      let text: string
      try {
        res = await options.fetchImpl(target, {
          method: req.method,
          headers: req.headers,
          body: req.body,
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'follow',
        })
        text = await res.text()
      } catch (err) {
        if (isAbortError(err)) {
          throw new Error(`请求超时（${timeoutMs}ms）：${origin}`, { cause: err })
        }
        throw new Error(`请求失败：${errMessage(err)}`, { cause: err })
      }

      if (res.url !== '' && res.url !== target) {
        let finalUrl: URL | null
        try {
          finalUrl = new URL(res.url)
        } catch {
          finalUrl = null
        }
        if (finalUrl !== null) {
          if (finalUrl.protocol !== 'http:' && finalUrl.protocol !== 'https:') {
            throw new Error(`请求被重定向到不支持的协议：${finalUrl.protocol}`)
          }
          ensureAllowed(pluginId, permissions, finalUrl)
        }
      }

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
        url: res.url !== '' ? res.url : target,
      }
    },
  }
}
