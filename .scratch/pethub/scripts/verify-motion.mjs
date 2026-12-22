import { writeFileSync } from 'node:fs'
import { connect, listTargets, petTarget } from './pethub-cdp.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

for (let i = 0; i < 80; i += 1) {
  try {
    if ((await listTargets()).some((t) => t.type === 'page' && petTarget(t))) break
  } catch {}
  await sleep(250)
}
await sleep(2000)

const targets = await listTargets()
const target = targets.find((t) => t.type === 'page' && petTarget(t))
const client = await connect(target)

const metricsExpr = `(() => {
  const c = document.querySelector('canvas')
  const ctx = c.getContext('2d')
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
  let count = 0, top = -1, bottom = -1, hash = 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = data[(y * width + x) * 4 + 3]
      if (a > 16) {
        count += 1
        if (top < 0) top = y
        bottom = y
        hash = (hash * 31 + x * 7 + y * 13 + a) % 1000000007
      }
    }
  }
  return JSON.stringify({ count, top, bottom, hash, width, height })
})()`

const shot = async (name) => {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(
    `D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`,
    Buffer.from(data, 'base64'),
  )
}

const m0 = JSON.parse(await client.evaluate(metricsExpr))
await shot('023-motion-idle-a.png')
await sleep(650)
const m1 = JSON.parse(await client.evaluate(metricsExpr))
await shot('023-motion-idle-b.png')
await sleep(650)
const m2 = JSON.parse(await client.evaluate(metricsExpr))
console.log('breath samples:', JSON.stringify({ m0, m1, m2 }))

const clickAt = `(() => {
  const c = document.querySelector('canvas')
  const ctx = c.getContext('2d')
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
  for (let y = Math.floor(height / 2); y < height; y += 2) {
    for (let x = Math.floor(width / 2) - 20; x < width; x += 2) {
      if (data[(y * width + x) * 4 + 3] > 32) {
        return JSON.stringify({ x: x / (c.width / 128), y: y / (c.height / 128) })
      }
    }
  }
  return null
})()`
const point = JSON.parse(await client.evaluate(clickAt))

const click = async () => {
  const opts = `{ clientX: ${point.x}, clientY: ${point.y}, screenX: ${point.x}, screenY: ${point.y}, button: 0, bubbles: true }`
  await client.evaluate(`document.dispatchEvent(new MouseEvent('mousedown', ${opts}))`)
  await sleep(60)
  await client.evaluate(`document.dispatchEvent(new MouseEvent('mouseup', ${opts}))`)
}
await click()
await sleep(350)
const petted = await client.evaluate('document.body.innerText')
await shot('023-motion-petted.png')
await sleep(1200)
await client.evaluate(`(async () => {
  const opts = { clientX: ${point.x}, clientY: ${point.y}, screenX: ${point.x}, screenY: ${point.y}, button: 0, bubbles: true }
  for (let i = 0; i < 3; i += 1) {
    document.dispatchEvent(new MouseEvent('mousedown', opts))
    document.dispatchEvent(new MouseEvent('mouseup', opts))
    await new Promise((r) => setTimeout(r, 80))
  }
})()`)
await sleep(400)
const annoyed = await client.evaluate('document.body.innerText')
await shot('023-motion-annoyed.png')
console.log('petted text:', JSON.stringify(petted))
console.log('annoyed text:', JSON.stringify(annoyed))
client.close()
