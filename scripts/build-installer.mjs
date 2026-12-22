import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const CACHE = process.env.ELECTRON_BUILDER_CACHE || 'D:\\Data\\electron-builder\\cache'
process.env.ELECTRON_BUILDER_CACHE = CACHE
process.env.ELECTRON_BUILDER_BINARIES_MIRROR ||=
  'https://npmmirror.com/mirrors/electron-builder-binaries/'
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
run(process.execPath, [cli, '--projectDir', join(ROOT, 'apps', 'shell'), '--win'], { shell: false })
