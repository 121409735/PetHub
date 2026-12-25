import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

// Electron 45 的 install.js 只读裸环境变量 electron_config_cache，而 npm 只注入 npm_config_ 前缀版本
const cache = process.env.npm_config_electron_config_cache
if (
  !process.env.electron_config_cache &&
  cache &&
  (process.platform === 'win32' || !/^[A-Za-z]:[\\/]/.test(cache))
) {
  process.env.electron_config_cache = cache
}
// GitHub 直连不可达时走 npmmirror 镜像；如需官方源可自行设置 ELECTRON_MIRROR 覆盖
process.env.ELECTRON_MIRROR ||= 'https://npmmirror.com/mirrors/electron/'

const require = createRequire(import.meta.url)
const installer = require.resolve('electron/install.js')
const result = spawnSync(process.execPath, [installer], { stdio: 'inherit', env: process.env })
process.exit(result.status ?? 1)
