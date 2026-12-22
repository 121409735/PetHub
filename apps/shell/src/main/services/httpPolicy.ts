export type HttpScheme = 'http' | 'https' | '*'

export interface HttpRule {
  scheme: HttpScheme
  host: string
  port: number | 'any' | null
}

const HOST_PATTERN = /^[a-z0-9.-]+$/
const IPV6_PATTERN = /^\[[0-9a-f:.]+\]$/

function defaultPort(scheme: 'http' | 'https'): number {
  return scheme === 'https' ? 443 : 80
}

function isValidHost(host: string): boolean {
  if (host === '*') return true
  if (host.startsWith('*.')) {
    const suffix = host.slice(2)
    if (!HOST_PATTERN.test(suffix)) return false
    if (suffix.startsWith('.') || suffix.endsWith('.') || suffix.includes('..')) return false
    return suffix.split('.').every((label) => label.length > 0)
  }
  if (IPV6_PATTERN.test(host)) return true
  if (!HOST_PATTERN.test(host)) return false
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) return false
  return true
}

function parsePort(raw: string): number | null {
  if (!/^\d{1,5}$/.test(raw)) return null
  const port = Number(raw)
  return port >= 1 && port <= 65535 ? port : null
}

export function parsePermission(permission: string): HttpRule | null {
  if (typeof permission !== 'string') return null
  const trimmed = permission.trim()
  const sep = trimmed.indexOf('://')
  if (sep <= 0) return null
  const scheme = trimmed.slice(0, sep).toLowerCase()
  if (scheme !== 'http' && scheme !== 'https' && scheme !== '*') return null
  const authority = trimmed.slice(sep + 3)
  if (authority === '' || /[/?#\s]/.test(authority)) return null

  let hostPart = authority
  let port: number | 'any' | null = null
  const parsePortToken = (raw: string): number | 'any' | null =>
    raw === '*' ? 'any' : parsePort(raw)
  if (authority.startsWith('[')) {
    const close = authority.indexOf(']')
    if (close < 0) return null
    hostPart = authority.slice(0, close + 1)
    const rest = authority.slice(close + 1)
    if (rest !== '') {
      if (!rest.startsWith(':')) return null
      port = parsePortToken(rest.slice(1))
      if (port === null) return null
    }
  } else {
    const colon = authority.lastIndexOf(':')
    if (colon >= 0) {
      hostPart = authority.slice(0, colon)
      port = parsePortToken(authority.slice(colon + 1))
      if (port === null) return null
    }
  }

  const host = hostPart.toLowerCase()
  if (!isValidHost(host)) return null
  return { scheme, host, port }
}

function matchesHost(ruleHost: string, hostname: string): boolean {
  if (ruleHost === '*') return true
  if (ruleHost.startsWith('*.')) return hostname.endsWith(ruleHost.slice(1))
  return hostname === ruleHost
}

export function normalizeRequestUrl(raw: unknown): URL {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new Error('pet.http.request 需要非空 url 字符串')
  }
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new Error(`无效的请求地址：${raw}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`仅支持 http/https 请求：${url.protocol}`)
  }
  return url
}

export const NETWORK_ANY_PERMISSION = 'network.any'

export function isHostAllowed(url: URL, permissions: readonly string[]): boolean {
  if (permissions.includes(NETWORK_ANY_PERMISSION)) return true
  const scheme = url.protocol === 'https:' ? 'https' : url.protocol === 'http:' ? 'http' : null
  if (scheme === null) return false
  const hostname = url.hostname.toLowerCase()
  const port = url.port === '' ? defaultPort(scheme) : Number(url.port)

  for (const permission of permissions) {
    const rule = parsePermission(permission)
    if (rule === null) continue
    if (rule.scheme !== '*' && rule.scheme !== scheme) continue
    if (rule.port !== 'any') {
      const expectedPort = rule.port === null ? defaultPort(scheme) : rule.port
      if (expectedPort !== port) continue
    }
    if (matchesHost(rule.host, hostname)) return true
  }
  return false
}
