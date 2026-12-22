import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { connect, listTargets, petTarget } from './pethub-cdp.mjs'

const PLUGIN_ID = 'asset-probe'
const PLUGIN_DIR = `D:/Data/PetHub/plugins/${PLUGIN_ID}`
const LABELS = ['idle', 'walk', 'pet', 'sleepy', 'work', 'lie']

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function findPet(timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const targets = await listTargets().catch(() => [])
    const target = targets.find((item) => item.type === 'page' && petTarget(item))
    if (target) return target
    await sleep(200)
  }
  return null
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

const metricsExpr = `(() => {
  const c = document.querySelector('canvas')
  const ctx = c.getContext('2d')
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
  let count = 0, left = -1, right = -1, top = -1, bottom = -1, hash = 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = data[(y * width + x) * 4 + 3]
      if (a > 16) {
        count += 1
        if (left < 0 || x < left) left = x
        if (x > right) right = x
        if (top < 0) top = y
        bottom = y
        hash = (hash * 31 + x * 7 + y * 13 + a) % 1000000007
      }
    }
  }
  return JSON.stringify({ count, left, right, top, bottom, hash, width, height })
})()`

rmSync(PLUGIN_DIR, { recursive: true, force: true })

const pet = await findPet(6000)
check('宠物窗口在线', pet !== null)
if (pet === null) {
  console.log('\nRESULT 1 FAIL（请先启动 dev 应用）')
  process.exit(1)
}
const client = await connect(pet)
const evalPet = (expression) => client.evaluate(expression)
const metrics = async () => JSON.parse(await evalPet(metricsExpr))

mkdirSync(PLUGIN_DIR, { recursive: true })
writeFileSync(
  `${PLUGIN_DIR}/plugin.json`,
  JSON.stringify(
    { id: PLUGIN_ID, name: '素材探针', version: '0.1.0', icon: 'star', permissions: [] },
    null,
    2,
  ),
)
writeFileSync(
  `${PLUGIN_DIR}/index.ts`,
  `import { definePlugin } from '@pet/plugin-sdk'

const ACTIONS = ${JSON.stringify(LABELS)} as const

export default definePlugin({
  setup(pet) {
    for (const action of ACTIONS) {
      pet.command(\`姿态:\${action}\`, { icon: 'star', run: () => pet.emote(action) })
    }
    pet.command('姿态:reset', { icon: 'star', run: () => pet.emote(null) })
  },
})
`,
)

let ready = false
for (let i = 0; i < 50; i += 1) {
  const commands = await evalPet(`window.petHost.getCommands()`)
  if (LABELS.every((label) => commands.some((item) => item.label === `姿态:${label}`))) {
    ready = true
    break
  }
  await sleep(200)
}
check('探针插件热加载并注册 6 个姿态命令', ready)

const commands = await evalPet(`window.petHost.getCommands()`)
const runLabel = async (label) => {
  const command = commands.find((item) => item.label === label)
  if (command === undefined) throw new Error(`command not found: ${label}`)
  await evalPet(`window.petHost.runCommand(${JSON.stringify(command.id)})`)
}

const setAction = async (action) => {
  await runLabel(`姿态:${action}`)
  await sleep(420)
  const emote = await evalPet(`window.petHost.getEmote()`)
  return { emote, m: await metrics() }
}

const idle = await setAction('idle')
check(
  'idle 可播放且 emote 生效',
  idle.emote === 'idle' && idle.m.count > 500,
  `emote=${idle.emote} pixels=${idle.m.count}`,
)

const walkA = await setAction('walk')
const walkB = await (async () => {
  await sleep(280)
  return metrics()
})()
check(
  'walk 可播放且交替换帧（画布哈希随时间变化）',
  walkA.emote === 'walk' && walkA.m.count > 500 && walkA.m.hash !== walkB.hash,
  `emote=${walkA.emote} hash ${walkA.m.hash}→${walkB.hash}`,
)

const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
writeFileSync(
  'D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/017-walk.png',
  Buffer.from(data, 'base64'),
)

const petM = await setAction('pet')
const sleepyM = await setAction('sleepy')
const workM = await setAction('work')
const lieM = await setAction('lie')
const actions = { pet: petM, sleepy: sleepyM, work: workM, lie: lieM }
for (const [name, sample] of Object.entries(actions)) {
  check(
    `${name} 可播放且 emote 生效`,
    sample.emote === name && sample.m.count > 500,
    `emote=${sample.emote} pixels=${sample.m.count}`,
  )
}

const bottoms = { idle: idle.m.bottom, walk: walkA.m.bottom, ...Object.fromEntries(Object.entries(actions).map(([k, v]) => [k, v.m.bottom])) }
const maxJump = Math.max(...Object.values(bottoms).map((value) => Math.abs(value - idle.m.bottom)))
check(
  '各姿态切换脚底位置不跳变（≤ 8 画布像素）',
  maxJump <= 8,
  `bottoms=${JSON.stringify(bottoms)} maxΔ=${maxJump}`,
)

const widthMismatch = Math.max(
  ...[idle.m, walkA.m, petM.m, sleepyM.m, workM.m, lieM.m].map((m) =>
    Math.abs((m.left + m.right) / 2 - idle.m.width / 2),
  ),
)
check('各姿态水平中心不漂移（≤ 8 画布像素）', widthMismatch <= 8, `maxCenterΔ=${widthMismatch}`)

await runLabel('姿态:reset')
await sleep(350)
const emoteReset = await evalPet(`window.petHost.getEmote()`)
check('emote(null) 还原', emoteReset === null, `emote=${emoteReset}`)

client.close()
rmSync(PLUGIN_DIR, { recursive: true, force: true })
await sleep(400)

const failed = results.filter((item) => !item.ok)
console.log(`RESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)
