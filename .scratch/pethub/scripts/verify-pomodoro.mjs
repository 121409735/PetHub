import { readFileSync, writeFileSync } from 'node:fs'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const STORAGE_FILE = 'D:/Data/PetHub/plugin-storage/pomodoro.json'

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
const evalPet = (expression) => evalOn(petTarget, expression)

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

const readCountdown = `document.querySelector('[data-testid="pomodoro-countdown"]')?.textContent?.trim() ?? ''`
const readBodyText = `document.body.innerText`

const clickButton = (text) => `(() => {
  const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === ${JSON.stringify(text)})
  if (button === undefined) throw new Error('button not found: ' + ${JSON.stringify(text)})
  button.click()
  return true
})()`

function readStorage() {
  try {
    const parsed = JSON.parse(readFileSync(STORAGE_FILE, 'utf8'))
    return parsed?.timer ?? null
  } catch {
    return null
  }
}

async function openPanelByLabel(label) {
  const commands = await evalPet(`window.petHost.getCommands()`)
  const command = commands.find((item) => item.label === label)
  if (command === undefined) throw new Error(`command not found: ${label}`)
  await evalPet(`window.petHost.runCommand(${JSON.stringify(command.id)})`)
  if ((await findTarget(panelTarget, 8000)) === null) throw new Error('panel did not open')
  await sleep(700)
}

async function closePanelQuiet() {
  try {
    await evalPanel(`window.petPanel.closePanel()`)
  } catch {
    // 关闭面板会销毁窗口，CDP 连接断开属预期
  }
  await sleep(500)
}

const petReady = (await findTarget(petTarget, 5000)) !== null
check('宠物窗口在线', petReady)
if (!petReady) {
  console.log('\nRESULT 1 FAIL（请先启动 dev 应用再跑本脚本）')
  process.exit(1)
}

await openPanelByLabel('番茄钟')
const initialText = await evalPanel(readBodyText)
const initialCountdown = await evalPanel(readCountdown)
check(
  '番茄钟面板默认 25:00',
  initialCountdown === '25:00' && initialText.includes('准备专注'),
  `${initialCountdown} | ${initialText.slice(0, 30).replace(/\n/g, ' ')}`,
)

await evalPanel(clickButton('开始'))
await sleep(500)
const startedState = readStorage()
const emoteOnStart = await evalPet(`window.petHost.getEmote()`)
check(
  '开始后工作态被覆盖为举番茄姿态',
  startedState?.status === 'running' && emoteOnStart === 'stretch',
  `status=${startedState?.status} emote=${emoteOnStart}`,
)

await sleep(2200)
const runningCountdown = await evalPanel(readCountdown)
check(
  '计时按真实时间推进',
  ['24:58', '24:57', '24:56'].includes(runningCountdown),
  runningCountdown,
)

await closePanelQuiet()
const emoteAfterClose = await evalPet(`window.petHost.getEmote()`)
const timeAfterClose = Date.now()
await sleep(1600)
const storageWhileClosed = readStorage()
const expectedRemaining = storageWhileClosed?.endsAt - timeAfterClose
check(
  '关闭面板后工作态复原且计时继续',
  emoteAfterClose === null &&
    storageWhileClosed?.status === 'running' &&
    expectedRemaining > 23 * 60_000 &&
    expectedRemaining < 25 * 60_000,
  `emote=${emoteAfterClose} remaining≈${Math.round(expectedRemaining / 1000)}s`,
)

await openPanelByLabel('番茄钟')
const reopenedCountdown = await evalPanel(readCountdown)
const reopenedEmote = await evalPet(`window.petHost.getEmote()`)
const [mm, ss] = reopenedCountdown.split(':').map(Number)
const reopenedSeconds = mm * 60 + ss
check(
  '重开面板显示正确剩余时间且重新覆盖姿态',
  reopenedSeconds <= 25 * 60 - 4 &&
    reopenedSeconds >= 25 * 60 - 12 &&
    reopenedEmote === 'stretch',
  `${reopenedCountdown} emote=${reopenedEmote}`,
)

await evalPanel(clickButton('暂停'))
await sleep(400)
const pausedCountdownA = await evalPanel(readCountdown)
const pausedState = readStorage()
const emotePaused = await evalPet(`window.petHost.getEmote()`)
await sleep(1300)
const pausedCountdownB = await evalPanel(readCountdown)
check(
  '暂停后冻结剩余时间并复原姿态',
  pausedState?.status === 'paused' &&
    emotePaused === null &&
    pausedCountdownA === pausedCountdownB,
  `${pausedCountdownA} vs ${pausedCountdownB} emote=${emotePaused}`,
)

await evalPanel(clickButton('继续'))
await sleep(400)
const resumedState = readStorage()
const emoteResumed = await evalPet(`window.petHost.getEmote()`)
check(
  '继续后恢复计时与覆盖姿态',
  resumedState?.status === 'running' && emoteResumed === 'stretch',
  `status=${resumedState?.status} emote=${emoteResumed}`,
)

await evalPanel(clickButton('重置'))
await sleep(400)
const resetState = readStorage()
const resetCountdown = await evalPanel(readCountdown)
const emoteReset = await evalPet(`window.petHost.getEmote()`)
check(
  '重置回 25:00 并清空姿态',
  resetState?.status === 'idle' && resetCountdown === '25:00' && emoteReset === null,
  `${resetCountdown} status=${resetState?.status} emote=${emoteReset}`,
)

await closePanelQuiet()
await openPanelByLabel('插件管理器')
await evalPanel(`window.petPanel.plugins.setEnabled('pomodoro', false)`)
await sleep(500)
writeFileSync(
  STORAGE_FILE,
  JSON.stringify(
    { timer: { status: 'running', durationMs: 5000, endsAt: Date.now() + 4000, remainingMs: 4000 } },
    null,
    2,
  ),
  'utf8',
)
await evalPanel(`window.petPanel.plugins.setEnabled('pomodoro', true)`)
await sleep(4400)
const finishedState = readStorage()
const emoteCelebrate = await evalPet(`window.petHost.getEmote()`)
const bubbleText = await evalPet(
  `document.querySelector('.pet-bubble')?.textContent?.trim() ?? ''`,
)
check(
  '到时切回待机并播放庆祝与气泡',
  finishedState?.status === 'idle' &&
    emoteCelebrate === 'pet' &&
    bubbleText.includes('番茄完成'),
  `status=${finishedState?.status} emote=${emoteCelebrate} bubble=${bubbleText}`,
)

await sleep(4200)
const emoteAfterCelebrate = await evalPet(`window.petHost.getEmote()`)
check('庆祝结束恢复待机姿态', emoteAfterCelebrate === null, `emote=${emoteAfterCelebrate}`)

await evalPanel(`window.petPanel.plugins.setEnabled('pomodoro', false)`)
await sleep(500)
writeFileSync(
  STORAGE_FILE,
  JSON.stringify(
    { timer: { status: 'running', durationMs: 3000, endsAt: Date.now() + 2500, remainingMs: 2500 } },
    null,
    2,
  ),
  'utf8',
)
await evalPanel(`window.petPanel.plugins.setEnabled('pomodoro', true)`)
await sleep(400)
await evalPanel(`window.petPanel.plugins.setEnabled('pomodoro', false)`)
await sleep(3200)
const afterDisable = readStorage()
const emoteAfterDisable = await evalPet(`window.petHost.getEmote()`)
const bubbleAfterDisable = await evalPet(
  `document.querySelector('.pet-bubble')?.textContent?.trim() ?? ''`,
)
check(
  '禁用插件后计时器不再触发完成通知',
  afterDisable?.status === 'running' &&
    emoteAfterDisable === null &&
    !bubbleAfterDisable.includes('番茄完成'),
  `status=${afterDisable?.status} emote=${emoteAfterDisable} bubble=${bubbleAfterDisable}`,
)

writeFileSync(
  STORAGE_FILE,
  JSON.stringify(
    { timer: { status: 'idle', durationMs: 1_500_000, endsAt: null, remainingMs: 1_500_000 } },
    null,
    2,
  ),
  'utf8',
)
await evalPanel(`window.petPanel.plugins.setEnabled('pomodoro', true)`)
await sleep(400)
await closePanelQuiet()

const failed = results.filter((item) => !item.ok)
console.log(`\nRESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)
