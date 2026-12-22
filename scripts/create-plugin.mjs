#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const TEMPLATE_DIRS = {
  basic: join(SCRIPT_DIR, '..', 'templates', 'plugin'),
  http: join(SCRIPT_DIR, '..', 'templates', 'plugin-http'),
}
const BUILTIN_PLUGINS_DIR = join(SCRIPT_DIR, '..', 'plugins')
const USER_PLUGINS_DIR = 'D:\\Data\\PetHub\\plugins'
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const ICON_PATTERN = /^[a-z0-9-]+$/

export function validatePluginId(id) {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    return '插件 id 只能使用小写字母、数字和连字符，且以字母或数字开头'
  }
  return null
}

function escapeForSingleQuote(value) {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

export function renderPluginFiles(options) {
  const idError = validatePluginId(options.id)
  if (idError !== null) throw new Error(idError)
  const name = typeof options.name === 'string' ? options.name.trim() : ''
  if (name === '') throw new Error('插件名称不能为空')
  const icon =
    typeof options.icon === 'string' && options.icon !== '' ? options.icon.trim() : 'star'
  if (!ICON_PATTERN.test(icon)) throw new Error('图标名只能使用小写字母、数字和连字符')

  const templateId = options.template ?? 'basic'
  const templateDir = TEMPLATE_DIRS[templateId]
  if (templateDir === undefined) {
    throw new Error(
      `未知插件模板：${templateId}（可选：${Object.keys(TEMPLATE_DIRS).join(' / ')}）`,
    )
  }

  const manifest = JSON.parse(readFileSync(join(templateDir, 'plugin.json'), 'utf8'))
  manifest.id = options.id
  manifest.name = name
  manifest.icon = icon

  const source = readFileSync(join(templateDir, 'index.tsx'), 'utf8')
    .replaceAll('__PLUGIN_NAME__', escapeForSingleQuote(name))
    .replaceAll('__PLUGIN_ICON__', escapeForSingleQuote(icon))

  return {
    'plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'index.tsx': source,
  }
}

export function scaffoldPlugin(options) {
  const parentDir =
    options.dir !== undefined
      ? resolve(options.dir)
      : options.builtin === true
        ? BUILTIN_PLUGINS_DIR
        : USER_PLUGINS_DIR
  const targetDir = join(parentDir, options.id)
  if (existsSync(targetDir)) {
    throw new Error(`目标目录已存在：${targetDir}`)
  }
  const files = renderPluginFiles(options)
  mkdirSync(targetDir, { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(targetDir, name), content, 'utf8')
  }
  return { targetDir, files: Object.keys(files) }
}

function usage() {
  return `用法：node scripts/create-plugin.mjs <plugin-id> [选项]

选项：
  --name <显示名>   插件显示名（默认与 id 相同）
  --icon <图标名>   菜单图标（默认 star）
  --template <模板> 模板 id：basic（默认，计数面板）/ http（HTTP 工具）
  --dir <目录>      生成到指定插件根目录下的 <plugin-id>/
  --builtin         生成到仓库内置插件目录 plugins/（默认生成到用户插件目录 D:\\Data\\PetHub\\plugins）
  -h, --help        显示帮助

示例：
  node scripts/create-plugin.mjs my-tool --name "我的工具"
  npm run new-plugin -- my-tool --name "我的工具" --builtin`
}

function parseArgs(argv) {
  const options = {
    id: '',
    name: '',
    icon: 'star',
    template: 'basic',
    dir: undefined,
    builtin: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      console.log(usage())
      process.exit(0)
    }
    if (arg === '--builtin') {
      options.builtin = true
      continue
    }
    if (arg === '--name' || arg === '--icon' || arg === '--template' || arg === '--dir') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error(`${arg} 缺少参数值`)
      i += 1
      if (arg === '--name') options.name = value
      else if (arg === '--icon') options.icon = value
      else if (arg === '--template') options.template = value
      else options.dir = value
      continue
    }
    if (arg.startsWith('--')) throw new Error(`未知选项：${arg}`)
    if (options.id !== '') throw new Error(`多余的位置参数：${arg}`)
    options.id = arg
  }
  if (options.id === '') throw new Error('缺少插件 id')
  if (options.name === '') options.name = options.id
  return options
}

function isMainModule() {
  return (
    process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  )
}

if (isMainModule()) {
  try {
    const options = parseArgs(process.argv.slice(2))
    const result = scaffoldPlugin(options)
    console.log(`已创建插件「${options.name}」→ ${result.targetDir}`)
    console.log(`文件：${result.files.join('、')}`)
    console.log('下一步：启动/保持 PetHub 运行，右键宠物即可看到新命令；保存文件会自动热重载。')
    console.log('API 与权限说明见 docs/插件开发指南.md')
  } catch (err) {
    console.error(`[create-plugin] ${err instanceof Error ? err.message : String(err)}`)
    console.error('')
    console.error(usage())
    process.exit(1)
  }
}
