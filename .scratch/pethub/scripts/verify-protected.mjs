import { writeFileSync } from 'node:fs'
import { evaluateOnTarget, listTargets, panelTarget, petTarget, connect } from './pethub-cdp.mjs'

for (let i = 0; i < 60; i += 1) {
  try {
    if ((await listTargets()).some(petTarget)) break
  } catch {}
  await new Promise((r) => setTimeout(r, 250))
}
await new Promise((r) => setTimeout(r, 1200))

await evaluateOnTarget(
  petTarget,
  `(async () => String(await window.petHost.runCommand('plugin-manager:0')))()`,
)
await new Promise((r) => setTimeout(r, 1200))

const buttons = await evaluateOnTarget(
  panelTarget,
  `JSON.stringify([...document.querySelectorAll('button')].filter((b) => ['禁用', '启用'].includes(b.textContent)).map((b) => ({ text: b.textContent, disabled: b.disabled, title: b.title })))`,
)
console.log('toggle buttons:', buttons)
console.log(
  'plugin-manager setEnabled(false):',
  await evaluateOnTarget(
    panelTarget,
    `(async () => { try { await window.petPanel.plugins.setEnabled('plugin-manager', false); return 'no error?!' } catch (e) { return String(e.message ?? e) } })()`,
  ),
)

console.log(
  'disable json-pretty:',
  await evaluateOnTarget(
    panelTarget,
    `(async () => { await window.petPanel.plugins.setEnabled('json-pretty', false); return 'ok' })()`,
  ),
)
await new Promise((r) => setTimeout(r, 1200))
console.log(
  'commands after disable:',
  await evaluateOnTarget(
    petTarget,
    `(async () => JSON.stringify((await window.petHost.getCommands()).map((c) => c.id)))()`,
  ),
)

console.log(
  're-enable json-pretty:',
  await evaluateOnTarget(
    panelTarget,
    `(async () => { await window.petPanel.plugins.setEnabled('json-pretty', true); return 'ok' })()`,
  ),
)
await new Promise((r) => setTimeout(r, 1200))
console.log(
  'commands after enable:',
  await evaluateOnTarget(
    petTarget,
    `(async () => JSON.stringify((await window.petHost.getCommands()).map((c) => c.id)))()`,
  ),
)

const target = (await listTargets()).find(panelTarget)
const client = await connect(target)
const shot = await client.send('Page.captureScreenshot', { format: 'png' })
client.close()
writeFileSync('.scratch/pethub/shots/012-plugin-manager.png', Buffer.from(shot.data, 'base64'))
console.log('screenshot updated')
