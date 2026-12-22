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
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`, Buffer.from(data, 'base64'))
}

const pet = await waitTarget(petTarget, '宠物窗')
const petClient = await connect(pet)
const panelClientStore = { client: null }
const getPanel = async () => {
  if (panelClientStore.client) return panelClientStore.client
  const target = await waitTarget(panelTarget, '面板窗')
  panelClientStore.client = await connect(target)
  await sleep(800)
  return panelClientStore.client
}

// 1. 初始状态
const state0 = JSON.parse(await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'))
check('初始形象为 builtin-atlas', state0.active?.id === 'builtin-atlas', state0.active)
check('初始尺寸 128×128', state0.active?.sizeHint?.width === 128 && state0.active?.sizeHint?.height === 128)

// 2. 菜单命令
const commands = JSON.parse(await petClient.evaluate('window.petHost.getCommands().then((c) => JSON.stringify(c))'))
const switcher = commands.find((c) => c.label === '切换形象' || c.name === '切换形象' || c.title === '切换形象')
check('菜单含「切换形象」', Boolean(switcher), commands.map((c) => c.label ?? c.name ?? c.title ?? c.id))
if (!switcher) throw new Error('缺少切换形象命令')
await petClient.evaluate(`window.petHost.runCommand(${JSON.stringify(switcher.id)})`)

// 3. 面板列表
const panel = await getPanel()
const list = JSON.parse(await panel.evaluate('window.petPanel.avatar.list().then((l) => JSON.stringify(l))'))
const byId = Object.fromEntries(list.map((a) => [a.id, a]))
check('列表含 4 个形象', list.length === 4, list.map((a) => `${a.id}:${a.available}`))
check('broken-pack 不可用且有错误', byId['broken-pack']?.available === false && Boolean(byId['broken-pack']?.error), byId['broken-pack'])
check('square-test 可用', byId['square-test']?.available === true)
check('hang-test 可用', byId['hang-test']?.available === true)

// 4. 应用 square-test
await panel.evaluate(`window.petPanel.avatar.activate('square-test')`)
await sleep(1800)
const state1 = JSON.parse(await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'))
check('激活后状态为 square-test', state1.active?.id === 'square-test', state1.active?.id)
const size1 = JSON.parse(await petClient.evaluate('JSON.stringify({ w: innerWidth, h: innerHeight })'))
check('宠物窗尺寸 200×160', size1.w === 200 && size1.h === 160, size1)
const canvas1 = JSON.parse(
  await petClient.evaluate(`JSON.stringify((() => {
    const stage = document.querySelector('.pet-canvas')
    const canvas = stage?.querySelector('canvas')
    return canvas ? { w: canvas.style.width, h: canvas.style.height, cls: canvas.className } : null
  })())`),
)
check('canvas 尺寸 200px×160px', canvas1?.w === '200px' && canvas1?.h === '160px', canvas1)
await shot(petClient, '024-square-pet.png')
await shot(panel, '024-switcher-panel.png')

// 5a. 面板打开时宠物吸附在面板顶部（petBottom - 8 ≈ panelTop）
const dock = JSON.parse(
  await petClient.evaluate('JSON.stringify({ x: screenX, y: screenY })'),
)
const panelRect = JSON.parse(
  await panel.evaluate('JSON.stringify({ x: screenX, y: screenY })'),
)
check('宠物吸附面板顶部', Math.abs(dock.y + 160 - 8 - panelRect.y) <= 12, { dock, panelRect })

// 5b. 面板开着会进入工作/躺下态，先关面板再验证摸头（方形整块命中）
await panel.evaluate('window.petPanel.closePanel()')
await sleep(1200)
const petted = await petClient.evaluate(`(async () => {
  const opts = (type) => ({ clientX: 100, clientY: 120, screenX: 100, screenY: 120, button: 0, bubbles: true })
  document.dispatchEvent(new MouseEvent('mousedown', opts()))
  await new Promise((r) => setTimeout(r, 60))
  document.dispatchEvent(new MouseEvent('mouseup', opts()))
  await new Promise((r) => setTimeout(r, 400))
  return document.body.innerText
})()`)
check('点击宠物触发摸头气泡', /摸|戳|开心|好舒服|嘿嘿/.test(petted), petted.slice(0, 80))
await shot(petClient, '024-square-petted.png')
await sleep(1500)

// 6. 重新打开切换器（关闭时面板窗已销毁，需重连），切回内置
panelClientStore.client?.close()
panelClientStore.client = null
await petClient.evaluate(`window.petHost.runCommand(${JSON.stringify(switcher.id)})`)
const panel2 = await getPanel()
await panel2.evaluate(`window.petPanel.avatar.activate('builtin-atlas')`)
await sleep(1500)
const state2 = JSON.parse(await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'))
check('切回 builtin-atlas', state2.active?.id === 'builtin-atlas', state2.active?.id)
const size2 = JSON.parse(await petClient.evaluate('JSON.stringify({ w: innerWidth, h: innerHeight })'))
check('宠物窗恢复 128×128', size2.w === 128 && size2.h === 128, size2)

// 7. hang-test 超时回退
await panel2.evaluate(`window.petPanel.avatar.activate('hang-test')`)
await sleep(6500)
const state3 = JSON.parse(await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'))
check('挂起形象超时回退 builtin', state3.active?.id === 'builtin-atlas', state3.active?.id)
const errors = JSON.parse(await panel2.evaluate('window.petPanel.plugins.errors().then((e) => JSON.stringify(e))'))
const hangError = errors.find((e) => e.pluginId === 'avatar:hang-test')
check('插件管理器记录 avatar:hang-test 错误', Boolean(hangError), hangError ?? errors.map((e) => e.pluginId))
await shot(petClient, '024-fallback-pet.png')
await shot(panel2, '024-fallback-panel.png')

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
petClient.close()
if (panelClientStore.client) panelClientStore.client.close()
process.exit(failed.length === 0 ? 0 : 1)