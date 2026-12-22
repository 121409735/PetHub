import { describe, expect, it } from 'vitest'
import { isHostAllowed, normalizeRequestUrl, parsePermission } from './httpPolicy'

function url(raw: string): URL {
  return new URL(raw)
}

describe('parsePermission', () => {
  it('解析精确域名、端口、子域通配与全通配', () => {
    expect(parsePermission('https://api.example.com')).toEqual({
      scheme: 'https',
      host: 'api.example.com',
      port: null,
    })
    expect(parsePermission('http://127.0.0.1:8080')).toEqual({
      scheme: 'http',
      host: '127.0.0.1',
      port: 8080,
    })
    expect(parsePermission('https://*.example.com')).toEqual({
      scheme: 'https',
      host: '*.example.com',
      port: null,
    })
    expect(parsePermission('*://example.com')).toEqual({
      scheme: '*',
      host: 'example.com',
      port: null,
    })
    expect(parsePermission('https://*')).toEqual({ scheme: 'https', host: '*', port: null })
    expect(parsePermission('*://*:*')).toEqual({ scheme: '*', host: '*', port: 'any' })
    expect(parsePermission('http://127.0.0.1:*')).toEqual({
      scheme: 'http',
      host: '127.0.0.1',
      port: 'any',
    })
    expect(parsePermission('HTTPS://API.Example.COM')).toEqual({
      scheme: 'https',
      host: 'api.example.com',
      port: null,
    })
  })

  it('拒绝非法权限条目', () => {
    expect(parsePermission('')).toBeNull()
    expect(parsePermission('example.com')).toBeNull()
    expect(parsePermission('ftp://example.com')).toBeNull()
    expect(parsePermission('https://')).toBeNull()
    expect(parsePermission('https://example.com/path')).toBeNull()
    expect(parsePermission('https://example.com?x=1')).toBeNull()
    expect(parsePermission('https://example.com:0')).toBeNull()
    expect(parsePermission('https://example.com:99999')).toBeNull()
    expect(parsePermission('https://example.com:abc')).toBeNull()
    expect(parsePermission('https://example.com:*x')).toBeNull()
    expect(parsePermission('https://*.')).toBeNull()
    expect(parsePermission('https://*example.com')).toBeNull()
    expect(parsePermission('https://a..example.com')).toBeNull()
    expect(parsePermission('https://exa mple.com')).toBeNull()
  })
})

describe('isHostAllowed', () => {
  it('精确匹配：协议、域名、默认端口规范化', () => {
    const perms = ['https://api.example.com']
    expect(isHostAllowed(url('https://api.example.com/v1'), perms)).toBe(true)
    expect(isHostAllowed(url('https://API.EXAMPLE.COM/v1'), perms)).toBe(true)
    expect(isHostAllowed(url('https://api.example.com:443/v1'), perms)).toBe(true)
    expect(isHostAllowed(url('http://api.example.com/v1'), perms)).toBe(false)
    expect(isHostAllowed(url('https://api.example.com:8443/v1'), perms)).toBe(false)
    expect(isHostAllowed(url('https://sub.api.example.com/v1'), perms)).toBe(false)
  })

  it('带端口匹配只放行相同端口', () => {
    const perms = ['http://127.0.0.1:8080']
    expect(isHostAllowed(url('http://127.0.0.1:8080/a'), perms)).toBe(true)
    expect(isHostAllowed(url('http://127.0.0.1:8081/a'), perms)).toBe(false)
    expect(isHostAllowed(url('http://127.0.0.1/a'), perms)).toBe(false)
  })

  it('子域通配匹配任意层级子域，不匹配裸域与相似域名', () => {
    const perms = ['https://*.example.com']
    expect(isHostAllowed(url('https://a.example.com/'), perms)).toBe(true)
    expect(isHostAllowed(url('https://a.b.example.com/'), perms)).toBe(true)
    expect(isHostAllowed(url('https://example.com/'), perms)).toBe(false)
    expect(isHostAllowed(url('https://evilexample.com/'), perms)).toBe(false)
    expect(isHostAllowed(url('https://example.com.evil.test/'), perms)).toBe(false)
    expect(isHostAllowed(url('http://a.example.com/'), perms)).toBe(false)
  })

  it('通配协议与通配域名', () => {
    expect(isHostAllowed(url('http://example.com/'), ['*://example.com'])).toBe(true)
    expect(isHostAllowed(url('https://example.com/'), ['*://example.com'])).toBe(true)
    expect(isHostAllowed(url('https://example.com:8443/'), ['*://example.com'])).toBe(false)
    expect(isHostAllowed(url('https://anything.test/'), ['https://*'])).toBe(true)
    expect(isHostAllowed(url('http://anything.test/'), ['https://*'])).toBe(false)
    expect(isHostAllowed(url('https://anything.test/'), ['*://*'])).toBe(true)
    expect(isHostAllowed(url('http://anything.test/'), ['*://*'])).toBe(true)
    expect(isHostAllowed(url('http://127.0.0.1:3212/coffee'), ['*://*'])).toBe(false)
  })

  it('端口通配匹配任意端口', () => {
    const perms = ['*://*:*']
    expect(isHostAllowed(url('http://127.0.0.1:3212/coffee'), perms)).toBe(true)
    expect(isHostAllowed(url('https://anything.test:8443/'), perms)).toBe(true)
    expect(isHostAllowed(url('http://anything.test/'), perms)).toBe(true)
    expect(isHostAllowed(url('file:///etc/passwd'), perms)).toBe(false)
    expect(isHostAllowed(url('http://127.0.0.1:65535/'), ['http://127.0.0.1:*'])).toBe(true)
    expect(isHostAllowed(url('https://127.0.0.1:3212/'), ['http://127.0.0.1:*'])).toBe(false)
  })

  it('忽略非法条目，非 http/https 协议一律拒绝', () => {
    const perms = ['nonsense', 'ftp://example.com', 'https://api.example.com']
    expect(isHostAllowed(url('https://api.example.com/'), perms)).toBe(true)
    expect(isHostAllowed(url('file:///etc/passwd'), ['*://*'])).toBe(false)
    expect(isHostAllowed(url('https://example.com/'), [])).toBe(false)
  })
})

describe('normalizeRequestUrl', () => {
  it('接受 http/https，拒绝非法与其他协议', () => {
    expect(normalizeRequestUrl(' https://example.com/a ').toString()).toBe('https://example.com/a')
    expect(() => normalizeRequestUrl('')).toThrow('非空 url')
    expect(() => normalizeRequestUrl(123)).toThrow('非空 url')
    expect(() => normalizeRequestUrl('not a url')).toThrow('无效的请求地址')
    expect(() => normalizeRequestUrl('file:///etc/passwd')).toThrow('仅支持 http/https')
  })
})
