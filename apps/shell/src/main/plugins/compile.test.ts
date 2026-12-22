import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { compilePlugin } from './compile'

const SDK_ENTRY = join(process.cwd(), 'packages', 'plugin-sdk', 'src', 'index.ts')
const UI_ENTRY = join(process.cwd(), 'packages', 'ui', 'src', 'index.tsx')

const ENTRY_SOURCE = [
  "import { useState } from 'react'",
  '',
  'export function Panel() {',
  '  const [count] = useState(0)',
  '  return <div>{count}</div>',
  '}',
  '',
].join('\n')

let workDir = ''

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'pethub-compile-'))
  const pluginDir = join(workDir, 'plugin')
  await mkdir(pluginDir, { recursive: true })
  await writeFile(join(pluginDir, 'index.tsx'), ENTRY_SOURCE, 'utf8')
})

afterAll(async () => {
  if (workDir !== '') await rm(workDir, { recursive: true, force: true })
})

describe('compilePlugin（react 解析基准目录）', () => {
  it('从 resolveFrom 指定的宿主解析 react：主入口与面板都产出', async () => {
    const result = await compilePlugin({
      pluginId: 'resolve-ok',
      pluginDir: join(workDir, 'plugin'),
      buildDir: join(workDir, 'build'),
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      resolveFrom: join(process.cwd(), 'package.json'),
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.panelOutfile).toBeDefined()
    expect(result.panelWarning).toBeUndefined()
  })

  it('resolveFrom 指向没有 react 的目录时报编译错误，不再回落到 cwd', async () => {
    const bareDir = join(workDir, 'bare')
    await mkdir(bareDir, { recursive: true })
    await writeFile(join(bareDir, 'package.json'), '{}\n', 'utf8')

    const result = await compilePlugin({
      pluginId: 'resolve-fail',
      pluginDir: join(workDir, 'plugin'),
      buildDir: join(workDir, 'build'),
      sdkEntry: SDK_ENTRY,
      uiEntry: UI_ENTRY,
      resolveFrom: join(bareDir, 'package.json'),
    })

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.stage).toBe('compile')
    expect(result.error.message).toContain('react')
  })
})
