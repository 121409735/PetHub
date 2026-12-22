import { readFileSync, writeFileSync } from 'node:fs'
import { connect, listTargets, petTarget, panelTarget } from './pethub-cdp.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail)}` : ''}`)
}

const waitTarget = async (predicate, label) => {
  for (let i = 0; i < 80; i += 1) {
    try {
      const target = (await listTargets()).find((t) => t.type === 'page' && predicate(t))
      if (target) return target
    } catch {}
    await sleep(250)
  }
  throw new Error(`未找到窗口：${label}`)
}

const shot = async (client, name) => {
  try {
    const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(
      `D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`,
      Buffer.from(data, 'base64'),
    )
  } catch (err) {
    console.log(`WARN 截图失败 ${name} :: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const pet = await waitTarget(petTarget, '宠物窗')
const petClient = await connect(pet)
for (let i = 0; i < 40; i += 1) {
  const ready = await petClient.evaluate('typeof window.petHost !== "undefined"')
  if (ready === true) break
  await sleep(250)
}

const getState = async () =>
  JSON.parse(
    await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'),
  )

const canvasPixels = async () =>
  JSON.parse(
    await petClient.evaluate(`JSON.stringify((() => {
      const canvas = document.querySelector('.pet-canvas canvas')
      if (!canvas) return null
      const ctx = canvas.getContext('2d')
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let opaque = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 16) opaque += 1
      return { w: canvas.width, h: canvas.height, cssW: canvas.style.width, opaque }
    })())`),
  )

const commands = JSON.parse(
  await petClient.evaluate('window.petHost.getCommands().then((c) => JSON.stringify(c))'),
)
const switcher = commands.find((c) => (c.label ?? c.name ?? c.title) === '切换形象')
check('菜单含「切换形象」', Boolean(switcher))
if (!switcher) throw new Error('缺少切换形象命令')

const existing = (await listTargets()).find((t) => t.type === 'page' && panelTarget(t))
if (!existing) {
  await petClient.evaluate(`window.petHost.runCommand(${JSON.stringify(switcher.id)})`)
}
const panelTargetInfo = await waitTarget(panelTarget, '面板窗')
const panel = await connect(panelTargetInfo)
await sleep(900)

const list = JSON.parse(
  await panel.evaluate('window.petPanel.avatar.list().then((l) => JSON.stringify(l))'),
)
const byId = Object.fromEntries(list.map((a) => [a.id, a]))
const skins = ['pro-office', 'pro-medical', 'pro-education', 'pro-tech']
for (const id of skins) {
  const item = byId[id]
  check(
    `${id} 出现在切换器且可用`,
    item?.available === true && !item?.error && item?.thumbnail === `pethub-avatar://packs/user/${id}/preview.png`,
    item ?? null,
  )
}

let last = 'builtin-atlas'
for (const id of skins) {
  await panel.evaluate(`window.petPanel.avatar.activate(${JSON.stringify(id)})`)
  await sleep(1800)
  const state = await getState()
  check(`切换到 ${id}`, state.active?.id === id, state.active?.id)
  const pixels = await canvasPixels()
  check(
    `${id} 绘制出非空画面`,
    pixels !== null && pixels.opaque > 500,
    pixels,
  )
  await sleep(1200)
  const state2 = await getState()
  check(`${id} 帧推进后仍保持（未回退）`, state2.active?.id === id, state2.active?.id)
  await shot(petClient, `pro-skin-${id}.png`)
  last = id
}
await shot(panel, 'pro-skin-switcher.png')

check(
  'avatar-state.json 已持久化最后选择',
  JSON.parse(readFileSync('D:/Data/PetHub/avatar-state.json', 'utf8')).activeId === last,
  readFileSync('D:/Data/PetHub/avatar-state.json', 'utf8'),
)

// 关闭面板后点击宠物：命中与摸头气泡应与内置形象一致
await panel.evaluate('window.petPanel.closePanel()')
await sleep(1200)
const petted = await petClient.evaluate(`(async () => {
  const opts = () => ({ clientX: 64, clientY: 96, screenX: 64, screenY: 96, button: 0, bubbles: true })
  document.dispatchEvent(new MouseEvent('mousedown', opts()))
  await new Promise((r) => setTimeout(r, 60))
  document.dispatchEvent(new MouseEvent('mouseup', opts()))
  await new Promise((r) => setTimeout(r, 400))
  return document.body.innerText
})()`)
check(
  `${last} 点击命中并触发气泡`,
  /摸|戳|开心|好舒服|嘿嘿|呜|别|哼/.test(petted),
  petted.slice(0, 80),
)

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
petClient.close()
panel.close()
process.exit(failed.length === 0 ? 0 : 1)
