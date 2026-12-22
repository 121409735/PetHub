import { writeFileSync } from 'node:fs'
import { listTargets, panelTarget, connect, evaluateOnTarget } from './pethub-cdp.mjs'

await new Promise((r) => setTimeout(r, 1500))
console.log(
  'row text:',
  await evaluateOnTarget(
    panelTarget,
    `JSON.stringify([...document.querySelectorAll('div')].filter((d) => d.children.length === 0 && d.textContent === '已启用').map((d) => d.getBoundingClientRect().height))`,
  ),
)
const target = (await listTargets()).find(panelTarget)
const client = await connect(target)
const shot = await client.send('Page.captureScreenshot', { format: 'png' })
client.close()
writeFileSync('.scratch/pethub/shots/012-plugin-manager.png', Buffer.from(shot.data, 'base64'))
console.log('saved')
