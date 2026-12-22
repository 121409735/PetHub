import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const CWD = 'D:/Workspace/AiWorkSpace/PetHub'
const SIZES_FILE = 'D:/Data/PetHub/panel-sizes.json'
const ECHO_PORT = 3212

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function findTarget(predicate, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const targets = await listTargets().catch(() => [])
    const target = targets.find((item) => item.type === 'page' && predicate(item))
    if (target) return target
    await sleep(200)
  }
  return null
}

async function evalOn(predicate, expression) {
  const target = await findTarget(predicate)
  if (!target) throw new Error('target not found')
  const client = await connect(target)
  try {
    return await client.evaluate(expression)
  } finally {
    client.close()
  }
}

const evalPanel = (expression) => evalOn(panelTarget, expression)

const GEOMETRY = `(() => {
  const grip = document.querySelector('.panel-resize-grip')
  const rect = grip ? grip.getBoundingClientRect() : null
  return {
    screenX: window.screenX,
    screenY: window.screenY,
    outerW: window.outerWidth,
    outerH: window.outerHeight,
    dpr: window.devicePixelRatio,
    availW: window.screen.availWidth,
    availH: window.screen.availHeight,
    grip: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
  }
})()`

const PET_POS = `({
  screenX: window.screenX,
  outerW: window.outerWidth,
  outerH: window.outerHeight,
})`

function dragBy(geometry, deltaXDip, deltaYDip) {
  const grip = geometry.grip
  if (grip === null) throw new Error('grip not found')
  const dpr = geometry.dpr
  const fromX = Math.round((geometry.screenX + grip.x + grip.width / 2) * dpr)
  const fromY = Math.round((geometry.screenY + grip.y + grip.height / 2) * dpr)
  const toX = fromX + Math.round(deltaXDip * dpr)
  const toY = fromY + Math.round(deltaYDip * dpr)
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      '.scratch/pethub/scripts/drag.ps1',
      '-fromX',
      String(fromX),
      '-fromY',
      String(fromY),
      '-toX',
      String(toX),
      '-toY',
      String(toY),
    ],
    { cwd: CWD, stdio: 'inherit' },
  )
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

const readResult = `(() => {
  const errorNode = document.querySelector('.panel-error')
  const areas = [...document.querySelectorAll('textarea')]
  const responseArea = areas.find((area) => area.placeholder === '（空响应）')
  const badge = [...document.querySelectorAll('span')].find((node) => {
    const text = node.textContent?.trim() ?? ''
    return /^\\d{3} /.test(text) && text.length < 40
  })
  return {
    error: errorNode === null ? null : errorNode.textContent,
    body: responseArea === undefined ? null : responseArea.value,
    badge: badge === undefined ? null : badge.textContent.trim(),
  }
})()`

const clickByText = (text) => `
  const button = [...document.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === ${JSON.stringify(text)},
  )
  if (button === undefined) throw new Error('button not found: ' + ${JSON.stringify(text)})
  button.click()
`

async function openPanel() {
  await evalOn(petTarget, `window.petHost.runCommand('http-sender:0')`)
  if ((await findTarget(panelTarget, 8000)) === null) throw new Error('panel did not open')
  await sleep(900)
}

async function closePanelQuiet() {
  try {
    await evalPanel(`window.petPanel.closePanel()`)
  } catch {
    // 关闭面板会销毁窗口，CDP 连接断开属预期
  }
  await sleep(700)
}

rmSync(SIZES_FILE, { force: true })

const echoServer = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: true, url: req.url }))
})
await new Promise((resolve) => echoServer.listen(ECHO_PORT, '127.0.0.1', resolve))

const petReady = (await findTarget(petTarget, 5000)) !== null
check('宠物窗口在线', petReady)
if (!petReady) {
  echoServer.close()
  console.log('\nRESULT 1 FAIL（请先重启应用再跑本脚本）')
  process.exit(1)
}

await openPanel()
let geometry = await evalPanel(GEOMETRY)
check(
  '默认尺寸 360×420 且有缩放抓手',
  geometry.grip !== null &&
    Math.abs(geometry.outerW - 360) <= 4 &&
    Math.abs(geometry.outerH - 420) <= 4,
  `${geometry.outerW}×${geometry.outerH} grip=${geometry.grip !== null}`,
)

dragBy(geometry, 200, 140)
await sleep(500)
const enlarged = await evalPanel(GEOMETRY)
const petAfterEnlarge = await evalOn(petTarget, PET_POS)
const petCenter = petAfterEnlarge.screenX + petAfterEnlarge.outerW / 2
const panelCenter = enlarged.screenX + enlarged.outerW / 2
const expectedW = Math.min(geometry.outerW + 200, geometry.availW - geometry.screenX)
const expectedH = Math.min(geometry.outerH + 140, geometry.availH - geometry.screenY)
check(
  '拖抓手放大（受工作区右/下边界钳制）',
  Math.abs(enlarged.outerW - expectedW) <= 12 && Math.abs(enlarged.outerH - expectedH) <= 12,
  `期望 ≈ ${expectedW}×${expectedH}，实际 ${geometry.outerW}×${geometry.outerH} → ${enlarged.outerW}×${enlarged.outerH}`,
)
check(
  '放大时左上角不动、宠物重新吸附居中',
  enlarged.screenX === geometry.screenX &&
    enlarged.screenY === geometry.screenY &&
    Math.abs(petCenter - panelCenter) <= 8,
  `panelX ${geometry.screenX}→${enlarged.screenX}, pet-panel diff ${(petCenter - panelCenter).toFixed(1)}`,
)

dragBy(enlarged, -900, -900)
await sleep(500)
const minSize = await evalPanel(GEOMETRY)
check(
  '缩小钳制在 360×260',
  Math.abs(minSize.outerW - 360) <= 4 && Math.abs(minSize.outerH - 260) <= 4,
  `${minSize.outerW}×${minSize.outerH}`,
)

await closePanelQuiet()
await openPanel()
const reopened = await evalPanel(GEOMETRY)
check(
  '重开面板恢复上次尺寸',
  Math.abs(reopened.outerW - minSize.outerW) <= 4 &&
    Math.abs(reopened.outerH - minSize.outerH) <= 4,
  `${reopened.outerW}×${reopened.outerH}`,
)

const dprBefore = reopened.dpr
const wheel = (count, deltaY) => `(async () => {
  const fire = () => window.dispatchEvent(new WheelEvent('wheel', {
    deltaY: ${deltaY}, ctrlKey: true, bubbles: true, cancelable: true,
  }))
  for (let i = 0; i < ${count}; i++) {
    fire()
    await new Promise((resolve) => setTimeout(resolve, 90))
  }
  return window.devicePixelRatio
})()`
const zoomedIn = await evalPanel(wheel(3, -100))
const zoomedOut = await evalPanel(wheel(12, 100))
const dprAfterOut = await evalPanel(`window.devicePixelRatio`)
check(
  'Ctrl+滚轮放大生效',
  zoomedIn > dprBefore + 0.1,
  `dpr ${dprBefore}→${zoomedIn}`,
)
check(
  '缩小钳制在 0.8 倍',
  Math.abs(dprAfterOut - dprBefore * 0.8) <= 0.02,
  `dpr ${dprBefore}×0.8 vs ${dprAfterOut}（中间读数 ${zoomedOut}）`,
)

await closePanelQuiet()
await openPanel()
const resetZoom = await evalPanel(GEOMETRY)
check(
  '重开面板缩放回到 1.0',
  Math.abs(resetZoom.dpr - dprBefore) <= 0.01,
  `dpr ${dprBefore} vs ${resetZoom.dpr}`,
)

await evalPanel(`(async () => {
  const urlInput = document.querySelector('input[placeholder="https://example.com/api"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(urlInput, 'http://127.0.0.1:${ECHO_PORT}/hello')
  urlInput.dispatchEvent(new Event('input', { bubbles: true }))
  const timeoutInput = document.querySelector('input[aria-label="超时毫秒"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(timeoutInput, '5000')
  timeoutInput.dispatchEvent(new Event('input', { bubbles: true }))
})()`)
await sleep(200)
await evalPanel(`(async () => { ${clickByText('发送')} })()`)
let direct = null
for (let i = 0; i < 20; i++) {
  await sleep(250)
  direct = await evalPanel(readResult)
  if (direct.badge !== null || direct.error !== null) break
}
check(
  '全通配白名单：未按任何确认键直接拿到 200',
  direct.badge !== null && direct.badge.startsWith('200') && direct.error === null,
  `${direct.badge ?? ''} ${direct.error ?? ''}`.slice(0, 80),
)

await closePanelQuiet()
echoServer.close()

const failed = results.filter((item) => !item.ok)
console.log(`\nRESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)