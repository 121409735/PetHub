import { writeFileSync } from 'node:fs'
import { connect, listTargets, petTarget, panelTarget } from './pethub-cdp.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`)
}

const waitTarget = async (predicate, label) => {
  for (let i = 0; i < 100; i += 1) {
    try {
      const target = (await listTargets()).find((t) => t.type === 'page' && predicate(t))
      if (target) return target
    } catch {}
    await sleep(300)
  }
  throw new Error(`未找到窗口：${label}`)
}

const shot = async (client, name) => {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`, Buffer.from(data, 'base64'))
}

const pet = await waitTarget(petTarget, '宠物窗')
await sleep(2500)
const petClient = await connect(pet)
await petClient.evaluate('delete globalThis.__PET_LIVE2D_RUNTIME__')
let panelClient = null
let switcherId = null
const openPanel = async () => {
  if (switcherId === null) {
    const commands = JSON.parse(
      await petClient.evaluate('window.petHost.getCommands().then((c) => JSON.stringify(c))'),
    )
    const found = commands.find((c) => c.label === '切换形象' || c.name === '切换形象')
    if (!found) throw new Error('缺少切换形象命令')
    switcherId = found.id
  }
  await petClient.evaluate(`window.petHost.runCommand(${JSON.stringify(switcherId)})`)
  const target = await waitTarget(panelTarget, '面板窗')
  panelClient = await connect(target)
  await sleep(700)
  return panelClient
}
const closePanel = async () => {
  await panelClient.evaluate('window.petPanel.closePanel()')
  panelClient.close()
  panelClient = null
  await sleep(900)
}
const petState = async () =>
  JSON.parse(await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'))

// 1. 插件加载与列表
let panel = await openPanel()
const list = JSON.parse(await panel.evaluate('window.petPanel.avatar.list().then((l) => JSON.stringify(l))'))
const l2d = list.find((a) => a.id === 'live2d-test')
check('列表含 live2d-test 且可用', l2d?.available === true && l2d?.renderer === 'live2d', l2d)
check('live2d-test 尺寸 180×220', l2d?.sizeHint?.width === 180 && l2d?.sizeHint?.height === 220)

// 2. 未注入运行时：明确报错并回退内置
await panel.evaluate(`window.petPanel.avatar.activate('live2d-test')`)
await sleep(1500)
const s1 = await petState()
check('无运行时回退 builtin-atlas', s1.active?.id === 'builtin-atlas', s1.active?.id)
const errors1 = JSON.parse(await panel.evaluate('window.petPanel.plugins.errors().then((e) => JSON.stringify(e))'))
const noRuntime = errors1.find((e) => e.pluginId === 'avatar:live2d-test')
check(
  '管理器可见 Live2D 运行时缺失错误',
  Boolean(noRuntime && /未加载 Live2D 运行时/.test(noRuntime.message)),
  noRuntime,
)
await shot(panel, '025-no-runtime-panel.png')

// 3. 注入假运行时后应用成功
await petClient.evaluate(`(() => {
  window.__l2dLog = []
  window.__PET_LIVE2D_RUNTIME__ = {
    create: async ({ canvas, modelUrl, width, height, dpr }) => {
      window.__l2dLog.push({ type: 'create', modelUrl, width, height, dpr })
      const g = canvas.getContext('2d')
      const draw = (label) => {
        if (!g) return
        g.setTransform(dpr, 0, 0, dpr, 0, 0)
        g.clearRect(0, 0, width, height)
        g.fillStyle = '#6c8cff'
        g.fillRect(20, 20, width - 40, height - 40)
        g.fillStyle = '#ffffff'
        g.font = '14px sans-serif'
        g.fillText('LIVE2D ' + label, 30, 46)
      }
      draw('boot')
      return {
        setMotion(group, opts) {
          window.__l2dLog.push({ type: 'motion', group, loop: opts.loop, bounce: opts.bounce === true })
          draw(group)
        },
        update() {},
        hitTest(x, y) {
          return x >= 20 && y >= 20 && x < width - 20 && y < height - 20
        },
        resize() {},
        dispose() {
          window.__l2dLog.push({ type: 'dispose' })
        },
      }
    },
  }
})()`)
await panel.evaluate(`window.petPanel.avatar.activate('live2d-test')`)
await sleep(1500)
const s2 = await petState()
check('live2d-test 应用成功', s2.active?.id === 'live2d-test', s2.active?.id)
const size2 = JSON.parse(await petClient.evaluate('JSON.stringify({ w: innerWidth, h: innerHeight })'))
check('宠物窗尺寸 180×220', size2.w === 180 && size2.h === 220, size2)
const log2 = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog)'))
const create2 = log2.find((e) => e.type === 'create')
check(
  '模型 URL 经 pethub-avatar 解析',
  create2?.modelUrl === 'pethub-avatar://packs/user/live2d-test/misaki/misaki.model3.json',
  create2,
)
check(
  'create 收到尺寸与 dpr',
  create2?.width === 180 && create2?.height === 220 && create2?.dpr >= 1,
  create2,
)
check(
  '挂载时 lie 未映射，按循环语义保持不动（无 motion）',
  log2.every((e) => e.type !== 'motion'),
  log2,
)
const panelRect = JSON.parse(await panel.evaluate('JSON.stringify({ x: screenX, y: screenY })'))
const petRect = JSON.parse(await petClient.evaluate('JSON.stringify({ x: screenX, y: screenY })'))
check('Live2D 宠物吸附面板顶部', Math.abs(petRect.y + 220 - 8 - panelRect.y) <= 12, { petRect, panelRect })
await shot(petClient, '025-live2d-pet.png')
await shot(panel, '025-switcher-panel.png')

// 4. 关闭面板后 idle + 命中检测
await closePanel()
const logIdle = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog)'))
check('关面板后回落 Idle 循环', logIdle.some((e) => e.type === 'motion' && e.group === 'Idle' && e.loop === true))
const click = async (x, y) =>
  petClient.evaluate(`(async () => {
    const opts = { clientX: ${x}, clientY: ${y}, screenX: ${x}, screenY: ${y}, button: 0, bubbles: true }
    document.dispatchEvent(new MouseEvent('mousedown', opts))
    await new Promise((r) => setTimeout(r, 60))
    document.dispatchEvent(new MouseEvent('mouseup', opts))
    await new Promise((r) => setTimeout(r, 450))
    return document.body.innerText
  })()`)
const before = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog.length)'))
await click(90, 110)
const textCenter = await petClient.evaluate('document.body.innerText')
const logCenter = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog)'))
check(
  '内部区域命中触发 pet→TapBody（一次性）',
  logCenter.slice(before).some((e) => e.type === 'motion' && e.group === 'TapBody' && e.loop === false),
  logCenter.slice(before),
)
check('摸头气泡仍正常', textCenter.includes('嘿嘿，摸摸头～'), textCenter)
await sleep(1200)
const beforeMiss = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog.length)'))
await click(5, 5)
const logMiss = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog)'))
check(
  '外部区域（透明区）不触发摸头',
  logMiss.slice(beforeMiss).every((e) => e.type !== 'motion'),
  logMiss.slice(beforeMiss),
)
await shot(petClient, '025-live2d-petted.png')

// 5. 切回内置并验证 dispose
panel = await openPanel()
await panel.evaluate(`window.petPanel.avatar.activate('builtin-atlas')`)
await sleep(1200)
const logBack = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog)'))
const s3 = await petState()
check('切回 builtin-atlas', s3.active?.id === 'builtin-atlas', s3.active?.id)
check('旧 Live2D 适配器已 dispose', logBack.some((e) => e.type === 'dispose'), logBack)
const size3 = JSON.parse(await petClient.evaluate('JSON.stringify({ w: innerWidth, h: innerHeight })'))
check('恢复 128×128', size3.w === 128 && size3.h === 128, size3)

// 6. 往返切换 10 次，create/dispose 成对
await petClient.evaluate('window.__l2dLog = []')
for (let round = 0; round < 10; round += 1) {
  await panel.evaluate(`window.petPanel.avatar.activate('live2d-test')`)
  await sleep(450)
  await panel.evaluate(`window.petPanel.avatar.activate('builtin-atlas')`)
  await sleep(450)
}
const logLoop = JSON.parse(await petClient.evaluate('JSON.stringify(window.__l2dLog)'))
const creates = logLoop.filter((e) => e.type === 'create').length
const disposes = logLoop.filter((e) => e.type === 'dispose').length
check('10 次往返 create/dispose 配对（卸载优先）', creates === 10 && disposes === 10, { creates, disposes })
const sFinal = await petState()
check('最后停在 builtin-atlas', sFinal.active?.id === 'builtin-atlas', sFinal.active?.id)

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
petClient.close()
panelClient?.close()
process.exit(failed.length === 0 ? 0 : 1)