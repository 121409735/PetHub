import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const isMac = process.argv.includes('--mac')
if (isMac && process.platform !== 'darwin') {
  console.error(
    'macOS 安装包（dmg/zip）需在 macOS 上构建；Windows 上请使用 GitHub Actions 的 Release macOS 工作流。',
  )
  process.exit(1)
}
const CACHE =
  process.env.ELECTRON_BUILDER_CACHE ||
  (process.platform === 'win32'
    ? 'D:\\Data\\electron-builder\\cache'
    : join(homedir(), 'Library', 'Caches', 'electron-builder'))
process.env.ELECTRON_BUILDER_CACHE = CACHE
process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||=
  'https://npmmirror.com/mirrors/electron-builder-binaries/'
process.env.ELECTRON_MIRROR ||= 'https://npmmirror.com/mirrors/electron/'
mkdirSync(CACHE, { recursive: true })

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
    ...options,
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run('npm', ['run', 'build', '-w', '@pet/shell'])

const require = createRequire(join(ROOT, 'package.json'))
const cli = require.resolve('electron-builder/cli.js')
const cliArgs = ['--projectDir', join(ROOT, 'apps', 'shell')]
if (isMac) {
  cliArgs.push('--mac')
} else {
  cliArgs.push('--win', `-c.electronDist=${join(ROOT, 'node_modules', 'electron', 'dist')}`)
}
run(process.execPath, [cli, ...cliArgs], { shell: false })
