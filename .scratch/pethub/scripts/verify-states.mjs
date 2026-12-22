import { writeFileSync } from 'node:fs'
import { connect, listTargets, petTarget } from './pethub-cdp.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const targets = await listTargets()
const target = targets.find((t) => t.type === 'page' && petTarget(t))
const client = await connect(target)

const metricsExpr = `(() => {
  const c = document.querySelector('canvas')
  const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
  let count = 0, top = -1, bottom = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 16) {
        count += 1
        if (top < 0) top = y
        bottom = y
      }
    }
  }
  return JSON.stringify({ count, top, bottom })
})()`

const shot = async (name) => {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(
    `D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`,
    Buffer.from(data, 'base64'),
  )
}

const base = JSON.parse(await client.evaluate(metricsExpr))
let captured = 0
const deadline = Date.now() + 50000
while (Date.now() < deadline && captured < 1) {
  await sleep(200)
  const m = JSON.parse(await client.evaluate(metricsExpr))
  if (Math.abs(m.count - base.count) > base.count * 0.12) {
    captured += 1
    console.log('small action sample:', JSON.stringify(m), 'base', JSON.stringify(base))
    await shot('023-motion-smallaction.png')
  }
}
if (captured === 0) console.log('小动作 50s 内未捕获', JSON.stringify(base))

await client.evaluate(`(async () => { await window.petHost.runCommand('json-pretty:0') })()`)
await sleep(1200)
await shot('023-motion-work.png')
await sleep(1400)
await shot('023-motion-lie.png')
console.log('work/lie captured')
client.close()
