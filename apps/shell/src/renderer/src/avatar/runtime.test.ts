import { describe, expect, it } from 'vitest'
import { parseAvatarManifest } from '../../../shared/avatar'
import type { AvatarState } from '../../../shared/ipc'
import { builtinAtlasProvider } from './atlas/provider'
import { resolveProvider } from './runtime'

function stateFor(id: string, renderer: string, overrides: Partial<AvatarState> = {}): AvatarState {
  const parsed = parseAvatarManifest({
    schemaVersion: 1,
    id,
    name: '测试形象',
    version: '1.0.0',
    renderer,
    size: { width: 128, height: 128 },
  })
  if (!parsed.ok) throw new Error(parsed.error)
  return {
    active: {
      id,
      name: parsed.manifest.name,
      version: '1.0.0',
      renderer,
      source: 'user',
      sizeHint: { width: 128, height: 128 },
      anchor: { x: 0.5, y: 1 },
      actions: {},
      available: true,
    },
    manifest: parsed.manifest,
    scriptUrl: null,
    baseUrl: `pethub-avatar://packs/user/${id}/`,
    ...overrides,
  }
}

describe('resolveProvider', () => {
  it('内置与用户图集包都使用宿主内置图集 provider', async () => {
    await expect(
      resolveProvider(
        stateFor('builtin-atlas', 'atlas', {
          active: {
            id: 'builtin-atlas',
            name: '内置图集形象',
            version: '1.0.0',
            renderer: 'atlas',
            source: 'builtin',
            sizeHint: { width: 128, height: 128 },
            anchor: { x: 0.5, y: 1 },
            actions: {},
            available: true,
          },
          baseUrl: null,
        }),
      ),
    ).resolves.toBe(builtinAtlasProvider)
    await expect(resolveProvider(stateFor('pro-office', 'atlas'))).resolves.toBe(
      builtinAtlasProvider,
    )
  })

  it('外部渲染器缺少 scriptUrl 或状态不完整时拒绝', async () => {
    await expect(resolveProvider(stateFor('l2d', 'live2d'))).rejects.toThrow('缺少渲染插件：live2d')
    await expect(
      resolveProvider({ active: null, manifest: null, scriptUrl: null, baseUrl: null }),
    ).rejects.toThrow('形象状态不完整')
  })
})
