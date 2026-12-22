import { writeFileSync } from 'node:fs'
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
const panelStore = { client: null }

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
const getPanel = async () => {
  if (panelStore.client) return panelStore.client
  const existing = (await listTargets()).find((t) => t.type === 'page' && panelTarget(t))
  if (!existing) {
    await petClient.evaluate(`window.petHost.runCommand(${JSON.stringify(switcher.id)})`)
  }
  const target = await waitTarget(panelTarget, '面板窗')
  panelStore.client = await connect(target)
  await sleep(900)
  return panelStore.client
}

const panel = await getPanel()
const list = JSON.parse(
  await panel.evaluate('window.petPanel.avatar.list().then((l) => JSON.stringify(l))'),
)
const byId = Object.fromEntries(list.map((a) => [a.id, a]))
const office = byId['pro-office']
check('用户图集包 pro-office 可用', office?.available === true && !office?.error, office)
check(
  '用户图集包带预览缩略图',
  office?.thumbnail === 'pethub-avatar://packs/user/pro-office/preview.png',
  office?.thumbnail,
)
check(
  '缺图包 pro-missing 不可用并标错',
  byId['pro-missing']?.available === false &&
    /resources\.image/.test(byId['pro-missing']?.error?.message ?? ''),
  byId['pro-missing'],
)

await panel.evaluate(`window.petPanel.avatar.activate('pro-office')`)
await sleep(1800)
const state1 = await getState()
check('切换到用户图集包 pro-office', state1.active?.id === 'pro-office', state1.active?.id)
check(
  '用户图集包 scriptUrl 为空、baseUrl 指向用户目录',
  state1.scriptUrl === null && state1.baseUrl === 'pethub-avatar://packs/user/pro-office/',
  { scriptUrl: state1.scriptUrl, baseUrl: state1.baseUrl },
)
const pixels1 = await canvasPixels()
check(
  '用户图集包绘制出非空画面且画布可读像素（未被跨源污染）',
  pixels1 !== null && pixels1.opaque > 500,
  pixels1,
)
await sleep(1500)
const state1b = await getState()
check(
  '等待运行期帧推进后仍保持 pro-office（未回退）',
  state1b.active?.id === 'pro-office',
  state1b.active?.id,
)
await shot(petClient, 'skin-07-pro-office.png')
await shot(panel, 'skin-07-switcher.png')

// 关闭面板后点击宠物：alpha 命中采样应生效（触发摸头气泡）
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
  '用户图集包点击命中并触发摸头气泡',
  /摸|戳|开心|好舒服|嘿嘿|呜|别|哼/.test(petted),
  petted.slice(0, 80),
)
await sleep(800)
panelStore.client?.close()
panelStore.client = null
const panel2 = await getPanel()

// 坏图集包：mount 失败 → 回退内置并记录错误
await panel2.evaluate(`window.petPanel.avatar.activate('pro-broken')`)
await sleep(2200)
const state2 = await getState()
check(
  '坏图集包挂载失败回退 builtin-atlas',
  state2.active?.id === 'builtin-atlas',
  state2.active?.id,
)
const pixels2 = await canvasPixels()
check('回退后内置形象仍正常绘制', pixels2 !== null && pixels2.opaque > 500, pixels2)

// 切回内置
await panel2.evaluate(`window.petPanel.avatar.activate('builtin-atlas')`)
await sleep(1200)
const state3 = await getState()
check('切回 builtin-atlas', state3.active?.id === 'builtin-atlas', state3.active?.id)

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
petClient.close()
panelStore.client?.close()
process.exit(failed.length === 0 ? 0 : 1)
