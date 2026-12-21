import { mkdir, readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { PetApi, PluginDefinition } from '@pet/plugin-sdk'
import { compilePlugin } from './compile'
import { parseManifest } from './manifest'
import { PluginRegistry, type PendingCommand } from './registry'
import type { PluginError } from './types'

export interface LoadOptions {
  roots: string[]
  buildDir: string
  sdkEntry: string
  log?: (line: string) => void
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function formatPluginError(error: PluginError): string {
  const parts = [`[plugins] ${error.pluginId} 加载失败（${error.stage}）`]
  if (error.missingFields && error.missingFields.length > 0) {
    parts.push(`缺失字段: ${error.missingFields.join(', ')}`)
  }
  if (error.file) parts.push(`文件: ${error.file}`)
  parts.push(error.message)
  return parts.join(' | ')
}

async function listPluginDirs(root: string): Promise<string[]> {
  try {
    await mkdir(root, { recursive: true })
    const entries = await readdir(root, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

function createPetApi(pending: PendingCommand[]): PetApi {
  return {
    command(label, options) {
      if (typeof label !== 'string' || label.trim() === '') {
        throw new Error('pet.command 需要非空 label')
      }
      if (!options || typeof options.run !== 'function') {
        throw new Error(`pet.command("${label}") 缺少 run 函数`)
      }
      const icon =
        typeof options.icon === 'string' && options.icon !== '' ? options.icon : undefined
      pending.push({ label: label.trim(), icon, run: options.run })
    },
  }
}

function loadDefinition(outfile: string): PluginDefinition {
  const requireFromApp = createRequire(join(process.cwd(), 'package.json'))
  delete requireFromApp.cache[outfile]
  const mod = requireFromApp(outfile) as { default?: unknown }
  const candidate = (mod.default ?? mod) as Partial<PluginDefinition> | null
  if (!candidate || typeof candidate.setup !== 'function') {
    throw new Error('入口未导出 definePlugin 定义的插件（缺少 default.setup）')
  }
  return candidate as PluginDefinition
}

export async function loadPlugins(options: LoadOptions): Promise<PluginRegistry> {
  const log = options.log ?? ((line: string) => console.log(line))
  const registry = new PluginRegistry()

  const dirs: Array<{ dir: string; dirName: string }> = []
  for (const root of options.roots) {
    for (const name of await listPluginDirs(root)) {
      dirs.push({ dir: join(root, name), dirName: name })
    }
  }

  const fail = (error: PluginError): void => {
    registry.recordError(error)
    log(formatPluginError(error))
  }

  for (const { dir, dirName } of dirs) {
    const manifestPath = join(dir, 'plugin.json')
    let raw: string
    try {
      raw = await readFile(manifestPath, 'utf8')
    } catch (err) {
      fail({
        pluginId: dirName,
        stage: 'manifest',
        message: `缺少 plugin.json 或无法读取：${errMessage(err)}`,
        file: manifestPath,
      })
      continue
    }

    const parsed = parseManifest(raw, manifestPath, dirName)
    if (!parsed.ok) {
      fail(parsed.error)
      continue
    }
    const manifest = parsed.manifest

    if (registry.hasPlugin(manifest.id)) {
      fail({
        pluginId: manifest.id,
        stage: 'manifest',
        message: '插件 id 重复，已跳过后加载的同名插件',
        file: manifestPath,
      })
      continue
    }

    const compiled = await compilePlugin({
      pluginId: manifest.id,
      pluginDir: dir,
      buildDir: options.buildDir,
      sdkEntry: options.sdkEntry,
    })
    if (!compiled.ok) {
      fail(compiled.error)
      continue
    }

    let definition: PluginDefinition
    try {
      definition = loadDefinition(compiled.outfile)
    } catch (err) {
      fail({
        pluginId: manifest.id,
        stage: 'load',
        message: errMessage(err),
        file: compiled.outfile,
      })
      continue
    }

    const pending: PendingCommand[] = []
    try {
      await definition.setup(createPetApi(pending))
    } catch (err) {
      fail({
        pluginId: manifest.id,
        stage: 'runtime',
        message: `setup 抛出异常：${errMessage(err)}`,
        file: compiled.outfile,
      })
      continue
    }

    registry.addPlugin(manifest.id, manifest.icon, pending)
    log(`[plugins] 已加载 ${manifest.id}（${pending.length} 条命令）`)
  }

  return registry
}
