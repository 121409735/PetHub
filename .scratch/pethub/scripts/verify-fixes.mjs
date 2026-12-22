import { readFileSync, writeFileSync } from 'node:fs'
import { evaluateOnTarget, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

for (let i = 0; i < 80; i += 1) {
  try {
    if ((await listTargets()).some(petTarget)) break
  } catch {}
  await sleep(250)
}
await sleep(1500)

const run = async (id) => {
  await evaluateOnTarget(
    petTarget,
    `(async () => String(await window.petHost.runCommand(${JSON.stringify(id)})))()`,
  )
  await sleep(900)
}

// 1: 同插件换 panelId 应触发旧面板 panelClose
await run('switch-demo:0')
console.log(
  'panel A:',
  await evaluateOnTarget(panelTarget, 'document.body.innerText.includes("panel A")'),
)
await run('switch-demo:1')
console.log(
  'panel B:',
  await evaluateOnTarget(panelTarget, 'document.body.innerText.includes("panel B")'),
)
console.log(
  'pet bubble after switch:',
  await evaluateOnTarget(petTarget, 'document.body.innerText'),
)

// 4: 切面板清 toast；插件重载后清 toast 并保持可用
await run('json-pretty:0')
const toastCheck = `(async () => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
  const ta = document.querySelector('textarea')
  setter.call(ta, '{"a":1}')
  ta.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 120))
  ;[...document.querySelectorAll('button')].find((b) => b.textContent === '美化')?.click()
  await new Promise((r) => setTimeout(r, 120))
  return document.querySelector('.panel-toast')?.textContent ?? null
})()`
console.log('toast after format:', await evaluateOnTarget(panelTarget, toastCheck))
await run('plugin-manager:0')
console.log(
  'toast after switching panel:',
  await evaluateOnTarget(
    panelTarget,
    `document.querySelector('.panel-toast')?.textContent ?? null`,
  ),
)
await run('json-pretty:0')
console.log('toast before reload:', await evaluateOnTarget(panelTarget, toastCheck))
const srcPath = 'D:/Workspace/AiWorkSpace/PetHub/plugins/json-pretty/index.tsx'
writeFileSync(srcPath, readFileSync(srcPath, 'utf8'))
await sleep(1200)
console.log(
  'toast after plugin reload:',
  await evaluateOnTarget(
    panelTarget,
    `document.querySelector('.panel-toast')?.textContent ?? null`,
  ),
)
console.log(
  'panel alive after reload:',
  await evaluateOnTarget(panelTarget, `document.querySelectorAll('button').length > 0`),
)

// 2: 坏清单插件可禁用且错误消失，重新启用后恢复
await run('plugin-manager:0')
const info = await evaluateOnTarget(
  panelTarget,
  `(async () => {
    const list = await window.petPanel.plugins.list()
    const bad = list.find((p) => p.id === 'bad-manifest')
    await window.petPanel.plugins.setEnabled('bad-manifest', false)
    await new Promise((r) => setTimeout(r, 900))
    const list2 = await window.petPanel.plugins.list()
    const bad2 = list2.find((p) => p.id === 'bad-manifest')
    const errors2 = (await window.petPanel.plugins.errors()).map((e) => e.pluginId)
    await window.petPanel.plugins.setEnabled('bad-manifest', true)
    await new Promise((r) => setTimeout(r, 900))
    const errors3 = (await window.petPanel.plugins.errors()).map((e) => e.pluginId)
    return JSON.stringify({ before: bad, afterDisable: bad2, errors2, errors3 })
  })()`,
)
console.log('bad-manifest flow:', info)
