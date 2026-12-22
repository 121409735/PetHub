import { mkdirSync, watch, type FSWatcher } from 'node:fs'
import {
  AVATAR_SIZE_FALLBACK,
  BUILTIN_AVATAR_ID,
  BUILTIN_RENDERER,
  clampAvatarSize,
  type AvatarManifest,
} from '../../shared/avatar'
import type { AvatarInfo, AvatarState } from '../../shared/ipc'
import { importIncomingZips } from './import'
import {
  builtinAvatarPack,
  resolvePackFile,
  scanUserPacks,
  type AvatarPack,
} from './packs'
import { loadAvatarState, saveAvatarState, type AvatarStoreState } from './state'

const WATCH_DEBOUNCE_MS = 300

export interface AvatarRendererInfo {
  pluginId: string
  hasBundle: boolean
}

export interface AvatarServiceError {
  pluginId: string
  stage: 'load' | 'runtime'
  message: string
}

export interface AvatarServiceOptions {
  avatarsDir: string
  statePath: string
  renderers(): Map<string, AvatarRendererInfo>
  onChanged(): void
  recordError(error: AvatarServiceError): void
  notify?(message: string): void
  log(line: string): void
}

export interface AvatarService {
  list(): AvatarInfo[]
  activeInfo(): AvatarInfo | null
  state(): AvatarState
  activate(id: string, by: string): void
  reportFailed(id: string, error: string): void
  refresh(): void
  resolveUserAsset(id: string, relPath: string): string | null
  startWatching(): void
  dispose(): void
}

export function createAvatarService(options: AvatarServiceOptions): AvatarService {
  let packs: AvatarPack[] = []
  let store: AvatarStoreState = loadAvatarState(options.statePath)
  let watcher: FSWatcher | null = null
  let debounceTimer: NodeJS.Timeout | null = null
  let disposed = false

  const rendererAvailable = (renderer: string, source: AvatarPack['source']): boolean => {
    // 内置 atlas 适配器只认内置图集形象，用户包必须由插件提供渲染
    if (renderer === BUILTIN_RENDERER) return source === 'builtin'
    const entry = options.renderers().get(renderer)
    return entry !== undefined && entry.hasBundle
  }

  const thumbnailFor = (pack: AvatarPack): string | undefined => {
    if (pack.source !== 'user' || pack.dir === null || pack.manifest?.preview === undefined) {
      return undefined
    }
    const real = resolvePackFile(pack.dir, pack.manifest.preview)
    if (real === null) return undefined
    const rel = pack.manifest.preview
      .split(/[\\/]/)
      .map((part) => encodeURIComponent(part))
      .join('/')
    return `pethub-avatar://packs/user/${encodeURIComponent(pack.id)}/${rel}`
  }

  const toInfo = (pack: AvatarPack): AvatarInfo => {
    const base = {
      id: pack.id,
      source: pack.source,
      sizeHint: { width: AVATAR_SIZE_FALLBACK, height: AVATAR_SIZE_FALLBACK },
      anchor: { x: 0.5, y: 1 },
      actions: {},
    }
    if (pack.manifest === null) {
      return {
        ...base,
        name: pack.id,
        version: '',
        renderer: '',
        available: false,
        error: pack.error ?? { stage: 'manifest', message: '形象清单无效' },
      }
    }
    const manifest = pack.manifest
    const available = rendererAvailable(manifest.renderer, pack.source)
    const entry = options.renderers().get(manifest.renderer)
    const rendererError = available
      ? undefined
      : entry !== undefined && !entry.hasBundle
        ? { stage: 'renderer' as const, message: `渲染插件「${entry.pluginId}」缺少 avatar 入口` }
        : { stage: 'renderer' as const, message: `缺少渲染插件：${manifest.renderer}` }
    const thumbnail = thumbnailFor(pack)
    return {
      id: pack.id,
      name: manifest.name,
      version: manifest.version,
      renderer: manifest.renderer,
      source: pack.source,
      ...(thumbnail !== undefined ? { thumbnail } : {}),
      sizeHint: clampAvatarSize(manifest.size),
      anchor: manifest.anchor,
      actions: manifest.actions,
      available,
      ...(rendererError !== undefined ? { error: rendererError } : {}),
    }
  }

  const fallbackToBuiltin = (
    failedId: string,
    reason: string,
    stage: 'load' | 'runtime',
    notify: boolean,
  ): void => {
    store = { activeId: BUILTIN_AVATAR_ID }
    saveAvatarState(options.statePath, store)
    if (failedId !== BUILTIN_AVATAR_ID) {
      options.recordError({ pluginId: `avatar:${failedId}`, stage, message: reason })
      options.log(`[avatar] ${reason}，已回退内置形象`)
      if (notify) options.notify?.(`${reason}，已回退内置形象`)
    }
  }

  const resolveActivePack = (notify = false): AvatarPack => {
    const builtin = packs.find((pack) => pack.id === BUILTIN_AVATAR_ID) ?? builtinAvatarPack()
    if (store.activeId === BUILTIN_AVATAR_ID) return builtin
    const candidate = packs.find((pack) => pack.id === store.activeId)
    if (candidate === undefined) {
      fallbackToBuiltin(store.activeId, `形象「${store.activeId}」不存在`, 'load', notify)
      return builtin
    }
    if (candidate.manifest === null) {
      fallbackToBuiltin(
        candidate.id,
        `形象「${candidate.id}」清单无效：${candidate.error?.message ?? '未知错误'}`,
        'load',
        notify,
      )
      return builtin
    }
    if (!rendererAvailable(candidate.manifest.renderer, candidate.source)) {
      fallbackToBuiltin(
        candidate.id,
        `形象「${candidate.id}」缺少渲染插件：${candidate.manifest.renderer}`,
        'load',
        notify,
      )
      return builtin
    }
    return candidate
  }

  const rescan = (notify: boolean): void => {
    const incoming = importIncomingZips(options.avatarsDir)
    for (const id of incoming.imported) options.log(`[avatar] 已导入形象包 ${id}`)
    for (const failure of incoming.failed) {
      const suffix = failure.renamedTo !== null ? `（已重命名为 ${failure.renamedTo}）` : ''
      const message = `形象包「${failure.name}」导入失败：${failure.message}${suffix}`
      options.recordError({ pluginId: `avatar:zip:${failure.name}`, stage: 'load', message })
      options.log(`[avatar] ${message}`)
    }
    packs = [builtinAvatarPack(), ...scanUserPacks(options.avatarsDir)]
    resolveActivePack(notify)
  }

  rescan(false)

  const service: AvatarService = {
    list() {
      return packs.map(toInfo)
    },
    activeInfo() {
      return toInfo(resolveActivePack())
    },
    state() {
      const pack = resolveActivePack()
      const info = toInfo(pack)
      const manifest: AvatarManifest | null = pack.manifest
      if (manifest === null) {
        return { active: null, manifest: null, scriptUrl: null, baseUrl: null }
      }
      let scriptUrl: string | null = null
      if (manifest.renderer !== BUILTIN_RENDERER) {
        const entry = options.renderers().get(manifest.renderer)
        scriptUrl =
          entry !== undefined && entry.hasBundle
            ? `pethub-plugin://avatar/${encodeURIComponent(entry.pluginId)}/avatar.js`
            : null
      }
      const baseUrl =
        pack.source === 'user' ? `pethub-avatar://packs/user/${encodeURIComponent(pack.id)}/` : null
      return { active: info, manifest, scriptUrl, baseUrl }
    },
    activate(id, by) {
      const pack = packs.find((item) => item.id === id)
      if (pack === undefined) throw new Error(`形象不存在：${id}`)
      if (pack.manifest === null) {
        throw new Error(`形象「${id}」不可用：${pack.error?.message ?? '形象清单无效'}`)
      }
      if (!rendererAvailable(pack.manifest.renderer, pack.source)) {
        throw new Error(`形象「${id}」缺少渲染插件：${pack.manifest.renderer}`)
      }
      if (store.activeId === id) return
      store = { activeId: id }
      saveAvatarState(options.statePath, store)
      options.log(`[avatar] ${by} 切换到形象 ${id}`)
      options.onChanged()
    },
    reportFailed(id, error) {
      if (id === BUILTIN_AVATAR_ID) {
        options.recordError({
          pluginId: `avatar:${id}`,
          stage: 'runtime',
          message: `内置形象应用失败：${error}`,
        })
        return
      }
      if (store.activeId !== id) return
      fallbackToBuiltin(id, `形象「${id}」应用失败：${error}`, 'runtime', true)
      options.onChanged()
    },
    refresh() {
      rescan(true)
      options.onChanged()
    },
    resolveUserAsset(id, relPath) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return null
      const pack = packs.find((item) => item.id === id && item.source === 'user')
      if (pack === undefined || pack.dir === null) return null
      return resolvePackFile(pack.dir, relPath)
    },
    startWatching() {
      try {
        mkdirSync(options.avatarsDir, { recursive: true })
        watcher = watch(options.avatarsDir, { recursive: true }, () => {
          if (disposed) return
          if (debounceTimer !== null) clearTimeout(debounceTimer)
          debounceTimer = setTimeout(() => {
            debounceTimer = null
            if (!disposed) service.refresh()
          }, WATCH_DEBOUNCE_MS)
        })
        watcher.on('error', () => {
          // 目录被外部删除时忽略，下一次扫描重建
        })
      } catch {
        // 无法监听时仍可按需刷新
      }
    },
    dispose() {
      disposed = true
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer)
        debounceTimer = null
      }
      watcher?.close()
      watcher = null
    },
  }

  return service
}
