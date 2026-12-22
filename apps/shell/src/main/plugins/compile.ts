import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { build, type Plugin } from 'esbuild'
import type { PluginError } from './types'

const ENTRY_CANDIDATES = ['index.tsx', 'index.ts', 'index.js', 'index.mjs'] as const

const REACT_SHIM_EXPORTS = [
  'Children',
  'Component',
  'Fragment',
  'Profiler',
  'PureComponent',
  'StrictMode',
  'Suspense',
  'cloneElement',
  'createContext',
  'createElement',
  'createRef',
  'forwardRef',
  'isValidElement',
  'lazy',
  'memo',
  'startTransition',
  'use',
  'useActionState',
  'useCallback',
  'useContext',
  'useDebugValue',
  'useDeferredValue',
  'useEffect',
  'useEffectEvent',
  'useId',
  'useImperativeHandle',
  'useInsertionEffect',
  'useLayoutEffect',
  'useMemo',
  'useOptimistic',
  'useReducer',
  'useRef',
  'useState',
  'useSyncExternalStore',
  'useTransition',
  'version',
] as const

export type CompileResult =
  | {
      ok: true
      outfile: string
      entry: string
      panelOutfile?: string
      panelWarning?: string
      avatarOutfile?: string
    }
  | { ok: false; error: PluginError }

interface EsbuildFailure {
  errors?: Array<{ text: string; location?: { file: string; line: number; column: number } }>
  message?: string
}

function formatEsbuildError(err: unknown): string {
  const failure = err as EsbuildFailure
  if (Array.isArray(failure?.errors) && failure.errors.length > 0) {
    return failure.errors
      .map((item) => {
        const loc = item.location
        return loc ? `${loc.file}:${loc.line}:${loc.column} ${item.text}` : item.text
      })
      .join('；')
  }
  return err instanceof Error ? err.message : String(err)
}

export function resolveEntry(pluginDir: string): string | null {
  for (const name of ENTRY_CANDIDATES) {
    const candidate = join(pluginDir, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

function hostReactPlugin(resolveFrom: string): Plugin {
  const hostRequire = createRequire(resolveFrom)
  // 宿主可能在 asar 内，esbuild 原生二进制读不了 asar 路径，
  // 因此编译期只做可解析性校验，运行时再经由 createRequire 桥接加载。
  return {
    name: 'pet-host-react',
    setup(buildApi) {
      buildApi.onResolve({ filter: /^react(\/.*)?$/ }, (args) => {
        try {
          hostRequire.resolve(args.path)
        } catch {
          return { errors: [{ text: `宿主无法解析 ${args.path}` }] }
        }
        return { path: args.path, namespace: 'pet-host-react' }
      })
      buildApi.onLoad({ filter: /.*/, namespace: 'pet-host-react' }, (args) => ({
        contents: [
          "const { createRequire } = require('node:module')",
          `module.exports = createRequire(${JSON.stringify(resolveFrom)})(${JSON.stringify(args.path)})`,
        ].join('\n'),
        loader: 'js',
      }))
    },
  }
}

function panelRuntimePlugin(): Plugin {
  return {
    name: 'pet-panel-runtime',
    setup(buildApi) {
      buildApi.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'pet-runtime' }))
      buildApi.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({
        path: 'jsx-runtime',
        namespace: 'pet-runtime',
      }))
      buildApi.onResolve({ filter: /^react\/jsx-dev-runtime$/ }, () => ({
        path: 'jsx-dev-runtime',
        namespace: 'pet-runtime',
      }))
      buildApi.onLoad({ filter: /.*/, namespace: 'pet-runtime' }, (args) => {
        if (args.path === 'react') {
          const lines = [
            'const R = globalThis.__PET_RUNTIME__.React;',
            'export default R;',
            ...REACT_SHIM_EXPORTS.map((name) => `export const ${name} = R.${name};`),
          ]
          return { contents: lines.join('\n'), loader: 'js' }
        }
        if (args.path === 'jsx-runtime') {
          return {
            contents:
              'const J = globalThis.__PET_RUNTIME__.jsxRuntime;\nexport const Fragment = J.Fragment;\nexport const jsx = J.jsx;\nexport const jsxs = J.jsxs;\n',
            loader: 'js',
          }
        }
        return {
          contents:
            'const J = globalThis.__PET_RUNTIME__.jsxDevRuntime;\nexport const Fragment = J.Fragment;\nexport const jsxDEV = J.jsxDEV;\n',
          loader: 'js',
        }
      })
    },
  }
}

export async function compilePlugin(options: {
  pluginId: string
  pluginDir: string
  buildDir: string
  sdkEntry: string
  uiEntry: string
  resolveFrom?: string
  avatarEntry?: string
}): Promise<CompileResult> {
  const entry = resolveEntry(options.pluginDir)
  if (entry === null) {
    return {
      ok: false,
      error: {
        pluginId: options.pluginId,
        stage: 'compile',
        message: `找不到入口文件（期望 ${ENTRY_CANDIDATES.join(' / ')}）`,
        file: join(options.pluginDir, 'index.ts'),
      },
    }
  }

  const outDir = join(options.buildDir, options.pluginId)
  const outfile = join(outDir, 'index.cjs')
  try {
    await mkdir(dirname(outfile), { recursive: true })
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      jsx: 'automatic',
      outfile,
      alias: { '@pet/plugin-sdk': options.sdkEntry, '@pet/ui': options.uiEntry },
      plugins: [hostReactPlugin(options.resolveFrom ?? join(process.cwd(), 'package.json'))],
      logLevel: 'silent',
    })
  } catch (err) {
    return {
      ok: false,
      error: {
        pluginId: options.pluginId,
        stage: 'compile',
        message: formatEsbuildError(err),
        file: entry,
      },
    }
  }

  let avatarOutfile: string | undefined
  if (options.avatarEntry !== undefined) {
    const avatarPath = join(options.pluginDir, options.avatarEntry)
    if (!existsSync(avatarPath)) {
      return {
        ok: false,
        error: {
          pluginId: options.pluginId,
          stage: 'compile',
          message: `找不到 avatar 入口文件：${options.avatarEntry}`,
          file: avatarPath,
        },
      }
    }
    avatarOutfile = join(outDir, 'avatar.js')
    try {
      await build({
        entryPoints: [avatarPath],
        bundle: true,
        platform: 'browser',
        format: 'iife',
        globalName: '__petAvatarBundle',
        target: 'chrome128',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"' },
        outfile: avatarOutfile,
        alias: { '@pet/plugin-sdk': options.sdkEntry, '@pet/ui': options.uiEntry },
        plugins: [panelRuntimePlugin()],
        logLevel: 'silent',
      })
    } catch (err) {
      return {
        ok: false,
        error: {
          pluginId: options.pluginId,
          stage: 'compile',
          message: `avatar 入口编译失败：${formatEsbuildError(err)}`,
          file: avatarPath,
        },
      }
    }
  }

  const panelOutfile = join(outDir, 'panel.js')
  try {
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: 'browser',
      format: 'iife',
      globalName: '__petPluginBundle',
      target: 'chrome128',
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"' },
      outfile: panelOutfile,
      alias: { '@pet/plugin-sdk': options.sdkEntry, '@pet/ui': options.uiEntry },
      plugins: [panelRuntimePlugin()],
      logLevel: 'silent',
    })
    return {
      ok: true,
      outfile,
      entry,
      panelOutfile,
      ...(avatarOutfile !== undefined ? { avatarOutfile } : {}),
    }
  } catch (err) {
    return {
      ok: true,
      outfile,
      entry,
      panelWarning: formatEsbuildError(err),
      ...(avatarOutfile !== undefined ? { avatarOutfile } : {}),
    }
  }
}
