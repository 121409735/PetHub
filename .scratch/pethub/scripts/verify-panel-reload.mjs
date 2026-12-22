import { evaluateOnTarget, panelTarget, petTarget } from './pethub-cdp.mjs'
import { readFileSync, writeFileSync } from 'node:fs'

await new Promise((r) => setTimeout(r, 1200))
await evaluateOnTarget(
  petTarget,
  `(async () => String(await window.petHost.runCommand('event-demo:0')))()`,
)
await new Promise((r) => setTimeout(r, 1200))
console.log('panel v1:', await evaluateOnTarget(panelTarget, 'document.body.innerText'))

const file = 'D:/Data/PetHub/plugins/event-demo/index.tsx'
writeFileSync(file, readFileSync(file, 'utf8').replace('事件面板 v1', '事件面板 v2'))

for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 100))
  const text = await evaluateOnTarget(panelTarget, 'document.body.innerText')
  if (text.includes('v2')) {
    console.log('panel reloaded to v2 after', i * 100, 'ms')
    process.exit(0)
  }
}
console.log(
  'panel did not refresh:',
  await evaluateOnTarget(panelTarget, 'document.body.innerText'),
)
process.exit(1)
