import { writeFileSync } from 'node:fs'
import { evaluateOnTarget, listTargets, panelTarget, petTarget, connect } from './pethub-cdp.mjs'

const shots = 'D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots'

async function waitFor(check, label) {
  for (let i = 0; i < 40; i += 1) {
    try {
      if (await check()) return
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('timeout: ' + label)
}

await waitFor(async () => (await listTargets()).some(petTarget), 'pet window')

async function capture(predicate, file) {
  const target = (await listTargets()).find(predicate)
  if (!target) throw new Error('target missing: ' + file)
  const client = await connect(target)
  const shot = await client.send('Page.captureScreenshot', { format: 'png' })
  client.close()
  writeFileSync(file, Buffer.from(shot.data, 'base64'))
  console.log('saved', file)
}

await evaluateOnTarget(
  petTarget,
  `(async () => String(await window.petHost.runCommand('json-pretty:0')))()`,
)
await waitFor(
  async () =>
    await evaluateOnTarget(panelTarget, "document.querySelectorAll('textarea').length > 0"),
  'json panel',
)
await new Promise((r) => setTimeout(r, 600))
await evaluateOnTarget(
  panelTarget,
  `(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    const ta = document.querySelector('textarea')
    setter.call(ta, '{"name":"PetHub","tags":["desktop","pet"],"version":0.1}')
    ta.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((r) => setTimeout(r, 120))
    ;[...document.querySelectorAll('button')].find((b) => b.textContent === '美化')?.click()
    await new Promise((r) => setTimeout(r, 250))
    return 'ok'
  })()`,
)
await capture(panelTarget, shots + '/010-json-pretty-panel.png')

await evaluateOnTarget(
  petTarget,
  `(async () => String(await window.petHost.runCommand('plugin-manager:0')))()`,
)
await waitFor(
  async () => await evaluateOnTarget(panelTarget, "document.body.innerText.includes('插件列表')"),
  'manager panel',
)
await new Promise((r) => setTimeout(r, 600))
await capture(panelTarget, shots + '/012-plugin-manager.png')
