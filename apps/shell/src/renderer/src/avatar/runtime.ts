import { AVATAR_SIZE_FALLBACK, BUILTIN_RENDERER } from '../../../shared/avatar'
import type { AvatarState } from '../../../shared/ipc'
import { builtinAtlasProvider } from './atlas/provider'
import type {
  AvatarAction,
  AvatarAdapterV0,
  AvatarManifest,
  AvatarProviderV0,
  AvatarSize,
  AvatarTickResult,
} from './types'

const MOUNT_TIMEOUT_MS = 5000

interface AvatarBundleGlobal {
  __petAvatarBundle?: unknown
}

export interface AvatarRuntimeHost {
  reportAvatarApplied(id: string): Promise<void>
  reportAvatarFailed(id: string, error: string): Promise<void>
}

export interface AvatarRuntimeOptions {
  container: HTMLElement
  host: AvatarRuntimeHost
  getAction(): AvatarAction
  onStateChange?(state: AvatarState): void
  onError?(message: string): void
}

export interface AvatarRuntime {
  apply(state: AvatarState): void
  setAction(action: AvatarAction, opts?: { dropBounce?: boolean }): void
  tick(dtMs: number): AvatarTickResult
  hitTest(x: number, y: number): boolean
  dispose(): void
}

function extractProvider(bundle: unknown): AvatarProviderV0 | null {
  if (typeof bundle !== 'object' || bundle === null) return null
  const mod = bundle as { default?: unknown; provider?: unknown }
  const candidate = (mod.default ?? mod.provider ?? bundle) as Partial<AvatarProviderV0> | null
  if (
    candidate === null ||
    typeof candidate !== 'object' ||
    typeof candidate.renderer !== 'string' ||
    typeof candidate.mount !== 'function'
  ) {
    return null
  }
  return candidate as AvatarProviderV0
}

function loadScriptProvider(
  scriptUrl: string,
  expectedRenderer: string,
): Promise<AvatarProviderV0> {
  return new Promise((resolve, reject) => {
    const boot = globalThis as AvatarBundleGlobal
    boot.__petAvatarBundle = undefined
    const script = document.createElement('script')
    script.src = `${scriptUrl}?rev=${Date.now()}`
    script.async = true
    script.onload = () => {
      const provider = extractProvider(boot.__petAvatarBundle)
      if (provider === null) {
        reject(new Error(`渲染脚本未导出有效的 provider（期望 renderer=${expectedRenderer}）`))
        return
      }
      if (provider.renderer !== expectedRenderer) {
        reject(
          new Error(
            `渲染脚本声明的 renderer「${provider.renderer}」与形象要求「${expectedRenderer}」不一致`,
          ),
        )
        return
      }
      resolve(provider)
    }
    script.onerror = () => reject(new Error(`渲染脚本加载失败：${scriptUrl}`))
    document.head.appendChild(script)
  })
}

export function resolveProvider(state: AvatarState): Promise<AvatarProviderV0> {
  const active = state.active
  const manifest = state.manifest
  if (active === null || manifest === null) return Promise.reject(new Error('形象状态不完整'))
  // 图集渲染器内置在宿主里：内置包用打包资源，用户皮肤包由 provider 按 baseUrl 加载
  if (manifest.renderer === BUILTIN_RENDERER) {
    return Promise.resolve(builtinAtlasProvider)
  }
  if (state.scriptUrl === null) {
    return Promise.reject(new Error(`缺少渲染插件：${manifest.renderer}`))
  }
  return loadScriptProvider(state.scriptUrl, manifest.renderer)
}

export function createAvatarRuntime(options: AvatarRuntimeOptions): AvatarRuntime {
  let adapter: AvatarAdapterV0 | null = null
  let canvas: HTMLCanvasElement | null = null
  let manifest: AvatarManifest | null = null
  let activeId: string | null = null
  let seq = 0
  let disposed = false

  const clearCurrent = (): void => {
    if (adapter !== null) {
      try {
        adapter.dispose()
      } catch {
        // 适配器卸载异常不阻断切换
      }
      adapter = null
    }
    if (canvas !== null) {
      canvas.remove()
      canvas = null
    }
  }

  const report = (task: () => Promise<void>): void => {
    void task().catch((err: unknown) => {
      options.onError?.(`上报形象状态失败：${err instanceof Error ? err.message : String(err)}`)
    })
  }

  const apply = (state: AvatarState): void => {
    if (disposed) return
    seq += 1
    const token = seq
    clearCurrent()
    manifest = state.manifest
    activeId = state.active?.id ?? null
    options.onStateChange?.(state)

    const active = state.active
    const currentManifest = state.manifest
    if (active === null || currentManifest === null) return

    const size: AvatarSize = {
      width: active.sizeHint.width,
      height: active.sizeHint.height,
    }
    const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
    const nextCanvas = document.createElement('canvas')
    nextCanvas.className = 'pet-avatar-canvas'
    nextCanvas.style.display = 'block'
    nextCanvas.style.width = `${size.width}px`
    nextCanvas.style.height = `${size.height}px`
    nextCanvas.width = Math.max(1, Math.round(size.width * dpr))
    nextCanvas.height = Math.max(1, Math.round(size.height * dpr))
    options.container.appendChild(nextCanvas)
    canvas = nextCanvas

    let timedOut = false
    let timer: number | null = null
    const mountPromise = resolveProvider(state).then((provider) =>
      provider.mount({
        canvas: nextCanvas,
        size,
        dpr,
        manifest: currentManifest,
        baseUrl: state.baseUrl,
        onError: (message) => {
          if (token === seq && !disposed) {
            options.onError?.(`形象「${active.id}」运行期错误：${message}`)
          }
        },
      }),
    )
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = window.setTimeout(() => {
        timedOut = true
        reject(new Error(`形象「${active.id}」挂载超时（${MOUNT_TIMEOUT_MS / 1000}s）`))
      }, MOUNT_TIMEOUT_MS)
    })
    const settle = (): void => {
      if (timer !== null) {
        window.clearTimeout(timer)
        timer = null
      }
    }

    Promise.race([mountPromise, timeoutPromise])
      .then((mounted) => {
        settle()
        if (token !== seq || disposed || timedOut) {
          try {
            mounted.dispose()
          } catch {
            // 过期挂载的卸载异常忽略
          }
          return
        }
        adapter = mounted
        mounted.setAction(options.getAction())
        report(() => options.host.reportAvatarApplied(active.id))
      })
      .catch((error: unknown) => {
        settle()
        if (token !== seq || disposed) return
        clearCurrent()
        const message = error instanceof Error ? error.message : String(error)
        options.onError?.(`形象「${active.id}」挂载失败：${message}`)
        report(() => options.host.reportAvatarFailed(active.id, message))
      })
  }

  const failRuntime = (message: string): void => {
    if (adapter === null) return
    const failedId = activeId
    clearCurrent()
    options.onError?.(message)
    if (failedId !== null) {
      report(() => options.host.reportAvatarFailed(failedId, message))
    }
  }

  return {
    apply,
    setAction(action, opts) {
      if (disposed) return
      if (adapter === null) return
      try {
        adapter.setAction(action, opts)
      } catch (err) {
        failRuntime(
          `形象「${activeId ?? '未知'}」setAction 异常：${err instanceof Error ? err.message : String(err)}`,
        )
      }
    },
    tick(dtMs) {
      if (disposed || adapter === null) return {}
      try {
        return adapter.tick(dtMs)
      } catch (err) {
        failRuntime(
          `形象「${activeId ?? '未知'}」tick 异常：${err instanceof Error ? err.message : String(err)}`,
        )
        return {}
      }
    },
    hitTest(x, y) {
      if (disposed) return false
      if (adapter !== null && adapter.hitTest !== undefined) {
        try {
          return adapter.hitTest(x, y)
        } catch (err) {
          failRuntime(
            `形象「${activeId ?? '未知'}」hitTest 异常：${err instanceof Error ? err.message : String(err)}`,
          )
          return false
        }
      }
      if (canvas === null || manifest === null) return false
      try {
        const ctx = canvas.getContext('2d')
        if (ctx === null) return true
        const ratio = canvas.width / Math.max(1, canvas.clientWidth)
        const px = ctx.getImageData(
          Math.max(0, Math.min(canvas.width - 1, Math.floor(x * ratio))),
          Math.max(0, Math.min(canvas.height - 1, Math.floor(y * ratio))),
          1,
          1,
        ).data
        return px[3] > 0
      } catch {
        // WebGL 画布无法读像素时按整块可点击处理
        return true
      }
    },
    dispose() {
      disposed = true
      seq += 1
      clearCurrent()
      manifest = null
      activeId = null
    },
  }
}

export const DEFAULT_AVATAR_SIZE: AvatarSize = {
  width: AVATAR_SIZE_FALLBACK,
  height: AVATAR_SIZE_FALLBACK,
}
