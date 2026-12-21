import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { build } from 'esbuild'
import type { PluginError } from './types'

const ENTRY_CANDIDATES = ['index.tsx', 'index.ts', 'index.js', 'index.mjs'] as const

export type CompileResult =
  { ok: true; outfile: string; entry: string } | { ok: false; error: PluginError }

interface EsbuildFailure {
  errors?: Array<{ text: string; location?: { file: string; line: number; column: number } }>
  message?: string
}

function formatCompileError(err: unknown): string {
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

export async function compilePlugin(options: {
  pluginId: string
  pluginDir: string
  buildDir: string
  sdkEntry: string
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

  const outfile = join(options.buildDir, options.pluginId, 'index.cjs')
  try {
    await mkdir(dirname(outfile), { recursive: true })
    await build({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      outfile,
      alias: { '@pet/plugin-sdk': options.sdkEntry },
      logLevel: 'silent',
    })
    return { ok: true, outfile, entry }
  } catch (err) {
    return {
      ok: false,
      error: {
        pluginId: options.pluginId,
        stage: 'compile',
        message: formatCompileError(err),
        file: entry,
      },
    }
  }
}
