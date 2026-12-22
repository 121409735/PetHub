import { execFileSync } from 'node:child_process'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const SHOTS = 'D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function evalOn(predicate, expression) {
  const targets = await listTargets()
  const target = targets.find((item) => item.type === 'page' && predicate(item))
  if (!target) throw new Error('target not found')
  const client = await connect(target)
  try {
    return await client.evaluate(expression)
  } finally {
    client.close()
  }
}

const GEOMETRY = `(() => {
  const header = document.querySelector('.panel-header')
  const rect = header ? header.getBoundingClientRect() : null
  return {
    screenX: window.screenX,
    screenY: window.screenY,
    dpr: window.devicePixelRatio,
    screenW: screen.width,
    screenH: screen.height,
    header: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
  }
})()`

const PET_POS = `({ screenX: window.screenX, screenY: window.screenY, dpr: window.devicePixelRatio, outerW: window.outerWidth, outerH: window.outerHeight })`

const petClient = await connect(
  (await listTargets()).find((item) => item.type === 'page' && petTarget(item)),
)
await petClient.evaluate(`(async () => String(await window.petHost.runCommand('json-pretty:0')))()`)
petClient.close()

let panel = null
for (let i = 0; i < 40; i++) {
  await sleep(200)
  try {
    panel = await evalOn(panelTarget, GEOMETRY)
    if (panel.header) break
  } catch {
    panel = null
  }
}
if (!panel?.header) throw new Error('panel window did not open')

const dragCss = await evalOn(
  panelTarget,
  `getComputedStyle(document.querySelector('.panel-header')).getPropertyValue('-webkit-app-region')`,
)
const closeCss = await evalOn(
  panelTarget,
  `getComputedStyle(document.querySelector('.panel-close')).getPropertyValue('-webkit-app-region')`,
)
console.log('app-region header =', dragCss, '| close =', closeCss)

const before = { ...panel }
const petBefore = await evalOn(petTarget, PET_POS)
console.log('panel before', JSON.stringify(before))
console.log('pet before', JSON.stringify(petBefore))

const dpr = panel.dpr || 1
const fromX = Math.round((panel.screenX + panel.header.x + panel.header.width / 2) * dpr)
const fromY = Math.round((panel.screenY + panel.header.y + panel.header.height / 2) * dpr)
const deltaX = -300
const deltaY = 80
const toX = fromX + Math.round(deltaX * dpr)
const toY = fromY + Math.round(deltaY * dpr)

execFileSync(
  'powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.scratch/pethub/scripts/drag.ps1', '-fromX', String(fromX), '-fromY', String(fromY), '-toX', String(toX), '-toY', String(toY)],
  { cwd: 'D:/Workspace/AiWorkSpace/PetHub', stdio: 'inherit' },
)

await sleep(600)
const after = await evalOn(panelTarget, GEOMETRY)
const petAfter = await evalOn(petTarget, PET_POS)
console.log('panel after', JSON.stringify(after))
console.log('pet after', JSON.stringify(petAfter))

const moveX = after.screenX - before.screenX
const moveY = after.screenY - before.screenY
console.log('panel moved dx =', moveX, 'dy =', moveY)

const petCenter = petAfter.screenX + petAfter.outerW / 2
const panelCenter = after.screenX + after.header.x + after.header.width / 2
console.log('pet center x =', petCenter, 'panel center x =', panelCenter, 'diff =', petCenter - panelCenter)

const regionX = Math.round(Math.min(before.screenX, after.screenX) * dpr) - 20
const regionY = Math.round(Math.min(before.screenY, after.screenY) * dpr) - 20
const regionW = Math.round(720 * dpr)
const regionH = Math.round(620 * dpr)
execFileSync(
  'powershell.exe',
  ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.scratch/pethub/scripts/shot.ps1', '-x', String(regionX), '-y', String(regionY), '-w', String(regionW), '-h', String(regionH), '-out', `${SHOTS}/024-panel-drag.png`],
  { cwd: 'D:/Workspace/AiWorkSpace/PetHub', stdio: 'inherit' },
)

const ok = Math.abs(moveX - deltaX) <= 12 && Math.abs(moveY - deltaY) <= 12
const docked = Math.abs(petCenter - panelCenter) <= 8
console.log('RESULT drag', ok ? 'PASS' : 'FAIL', '| pet docked', docked ? 'PASS' : 'FAIL')