import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

// esbuild 在模块加载时读取 ESBUILD_BINARY_PATH 且不感知 asar，
// 必须在打包产物的所有 require 之前设置成 asar.unpacked 中的真实路径
const esbuildBootstrap = [
  ';(() => {',
  "  const { existsSync } = require('node:fs')",
  "  const { join } = require('node:path')",
  "  const exe = join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe')",
  '  if (!process.env.ESBUILD_BINARY_PATH && existsSync(exe)) process.env.ESBUILD_BINARY_PATH = exe',
  '})();',
].join('\n')

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        output: { banner: esbuildBootstrap },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react()],
    build: {
      // 渲染层 CSP 为 default-src 'self'，小图不可内联成 data URL
      assetsInlineLimit: 0,
    },
  },
})
