import { describe, expect, it } from 'vitest'
import { parseManifest } from './manifest'

const MANIFEST_PATH = 'D:\\plugins\\demo\\plugin.json'

describe('parseManifest', () => {
  it('合法清单返回解析结果', () => {
    const raw = JSON.stringify({
      id: 'demo',
      name: 'Demo',
      version: '0.1.0',
      icon: 'star',
      permissions: ['http'],
    })
    const result = parseManifest(raw, MANIFEST_PATH, 'folder')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.manifest).toEqual({
        id: 'demo',
        name: 'Demo',
        version: '0.1.0',
        icon: 'star',
        permissions: ['http'],
      })
    }
  })

  it('缺字段时给出 id、缺失字段与文件路径', () => {
    const raw = JSON.stringify({ id: 'missing-field', name: 'M', icon: 'x', permissions: [] })
    const result = parseManifest(raw, MANIFEST_PATH, 'folder')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.pluginId).toBe('missing-field')
      expect(result.error.stage).toBe('manifest')
      expect(result.error.missingFields).toEqual(['version'])
      expect(result.error.file).toBe(MANIFEST_PATH)
      expect(result.error.message).toContain('version')
    }
  })

  it('id 缺失或非法时回退到目录名', () => {
    const raw = JSON.stringify({
      id: 'Bad_ID',
      name: 'M',
      version: '1',
      icon: 'x',
      permissions: [],
    })
    const result = parseManifest(raw, MANIFEST_PATH, 'folder-name')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.pluginId).toBe('folder-name')
      expect(result.error.message).toContain('id')
    }
  })

  it('非 JSON 文本报 manifest 错误', () => {
    const result = parseManifest('{ not json', MANIFEST_PATH, 'broken')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.pluginId).toBe('broken')
      expect(result.error.stage).toBe('manifest')
      expect(result.error.message).toContain('JSON')
      expect(result.error.file).toBe(MANIFEST_PATH)
    }
  })
})
