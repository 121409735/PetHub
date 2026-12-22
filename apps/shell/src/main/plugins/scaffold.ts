import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import type { PluginScaffoldInput, PluginScaffoldResult, PluginTemplateInfo } from '@pet/plugin-sdk'
import { parseManifest } from './manifest'

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const ICON_PATTERN = /^[a-z0-9-]+$/

interface TemplateDescriptor extends PluginTemplateInfo {
  dir: string
}

const TEMPLATES: readonly TemplateDescriptor[] = [
  {
    id: 'basic',
    dir: 'plugin',
    name: '基础面板',
    description: '命令 + 面板 + storage 计数示例',
  },
  {
    id: 'http',
    dir: 'plugin-http',
    name: 'HTTP 工具',
    description: '带 http 权限声明与请求面板骨架',
  },
]

export function listPluginTemplates(): PluginTemplateInfo[] {
  return TEMPLATES.map(({ id, name, description }) => ({ id, name, description }))
}

export function validatePluginId(id: unknown): string | null {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    return '插件 id 只能使用小写字母、数字和连字符，且以字母或数字开头'
  }
  return null
}

function escapeForSingleQuote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

function normalizeInput(input: PluginScaffoldInput): {
  id: string
  name: string
  icon: string
  template: TemplateDescriptor
} {
  const idError = validatePluginId(input.id)
  if (idError !== null) throw new Error(idError)
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (name === '') throw new Error('插件名称不能为空')
  const icon =
    typeof input.icon === 'string' && input.icon.trim() !== '' ? input.icon.trim() : 'star'
  if (!ICON_PATTERN.test(icon)) throw new Error('图标名只能使用小写字母、数字和连字符')
  const templateId = input.template ?? 'basic'
  const template = TEMPLATES.find((item) => item.id === templateId)
  if (template === undefined) throw new Error(`未知插件模板：${templateId}`)
  return { id: input.id, name, icon, template }
}

export function renderTemplateFiles(
  templatesRoot: string,
  input: PluginScaffoldInput,
): { id: string; files: Record<string, string> } {
  const normalized = normalizeInput(input)
  const templateDir = join(templatesRoot, normalized.template.dir)
  const manifestPath = join(templateDir, 'plugin.json')
  const sourcePath = join(templateDir, 'index.tsx')
  if (!existsSync(manifestPath) || !existsSync(sourcePath)) {
    throw new Error(`插件模板缺失：${templateDir}`)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
  manifest.id = normalized.id
  manifest.name = normalized.name
  manifest.icon = normalized.icon
  const source = readFileSync(sourcePath, 'utf8')
    .replaceAll('__PLUGIN_NAME__', escapeForSingleQuote(normalized.name))
    .replaceAll('__PLUGIN_ICON__', escapeForSingleQuote(normalized.icon))
  return {
    id: normalized.id,
    files: {
      'plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
      'index.tsx': source,
    },
  }
}

export interface ScaffoldPluginOptions {
  templatesRoot: string
  userPluginsDir: string
  input: PluginScaffoldInput
  reservedIds?: readonly string[]
}

export function scaffoldPlugin(options: ScaffoldPluginOptions): PluginScaffoldResult {
  const { id, files } = renderTemplateFiles(options.templatesRoot, options.input)
  if (options.reservedIds?.includes(id) === true) {
    throw new Error(`插件 id 已存在：${id}`)
  }
  mkdirSync(options.userPluginsDir, { recursive: true })
  const targetDir = join(options.userPluginsDir, id)
  if (existsSync(targetDir)) throw new Error(`目标目录已存在：${targetDir}`)
  mkdirSync(targetDir, { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(targetDir, name), content, 'utf8')
  }
  return { id, dir: targetDir }
}

export interface InstallPluginOptions {
  sourceDir: string
  userPluginsDir: string
  reservedIds?: readonly string[]
}

export function installPluginFromDirectory(options: InstallPluginOptions): PluginScaffoldResult {
  const source = resolve(options.sourceDir)
  if (!existsSync(source)) throw new Error(`找不到插件目录：${options.sourceDir}`)
  const manifestPath = join(source, 'plugin.json')
  let raw: string
  try {
    raw = readFileSync(manifestPath, 'utf8')
  } catch {
    throw new Error(`所选目录没有 plugin.json：${options.sourceDir}`)
  }
  const parsed = parseManifest(raw, manifestPath, basename(source))
  if (!parsed.ok) {
    throw new Error(`插件清单无效：${parsed.error.message}`)
  }
  const { id } = parsed.manifest
  if (options.reservedIds?.includes(id) === true) {
    throw new Error(`插件 id 已存在：${id}`)
  }
  mkdirSync(options.userPluginsDir, { recursive: true })
  const targetDir = join(options.userPluginsDir, id)
  if (resolve(source) === resolve(targetDir)) {
    throw new Error(`该插件已在用户插件目录中：${targetDir}`)
  }
  if (existsSync(targetDir)) throw new Error(`目标目录已存在：${targetDir}`)
  cpSync(source, targetDir, {
    recursive: true,
    filter: (path) => {
      const name = basename(path)
      return name !== 'node_modules' && name !== '.git'
    },
  })
  return { id, dir: targetDir }
}
