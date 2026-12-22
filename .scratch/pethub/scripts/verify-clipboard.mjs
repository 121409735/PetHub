import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const CWD = 'D:/Workspace/AiWorkSpace/PetHub'
const HISTORY_FILE = 'D:/Data/PetHub/clipboard-history.json'
const DEFAULT_HOTKEY = 'CommandOrControl+Shift+V'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function ps(command) {
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], {
    encoding: 'utf8',
  }).trim()
}

function setClipboard(text) {
  ps(`Set-Clipboard -Value '${text.replace(/'/g, "''")}'`)
}

function getClipboard() {
  return ps('Get-Clipboard')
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

function sendHotkey(keys = 'ctrl+shift+v') {
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.scratch/pethub/scripts/keys.ps1', '-keys', keys],
    { cwd: CWD, stdio: 'inherit' },
  )
}

function clickClear() {
  return evalOn(
    panelTarget,
    `(() => {
      const button = [...document.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === '清空历史',
      )
      if (button !== undefined && !button.disabled) button.click()
    })()`,
  )
}

async function openPanelViaCommand() {
  await evalOn(petTarget, `window.petHost.runCommand('clipboard-history:0')`)
  return (await findTarget(panelTarget, 8000)) !== null
}

async function saveHotkeyInPanel(value) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await evalOn(
      panelTarget,
      `(async () => {
        const input = [...document.querySelectorAll('input')].find(
          (item) => item.placeholder === '${DEFAULT_HOTKEY}',
        )
        if (input === undefined) return 'no-input'
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        setter.call(input, ${JSON.stringify(value)})
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((resolve) => setTimeout(resolve, 100))
        const button = [...document.querySelectorAll('button')].find(
          (item) => item.textContent?.trim() === '保存',
        )
        if (button === undefined) return 'no-button'
        button.click()
        return 'saved'
      })()`,
    )
    if (result === 'saved') return
    await sleep(400)
  }
  throw new Error('快捷键面板未就绪')
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

const commandsProbe = `
  (async () => {
    const commands = await window.petHost.getCommands()
    return commands.map((cmd) => cmd.id)
  })()
`

const petReady = (await findTarget(petTarget, 5000)) !== null
check('宠物窗口在线', petReady)
if (!petReady) {
  console.log('\nRESULT 1 FAIL（请先重启应用再跑本脚本）')
  process.exit(1)
}

const commandIds = await evalOn(petTarget, commandsProbe)
check('插件命令已注册', commandIds.includes('clipboard-history:0'), commandIds.join(','))

check('命令拉起面板', await openPanelViaCommand())
await saveHotkeyInPanel(DEFAULT_HOTKEY)

sendHotkey()
const panelOpened = (await findTarget(panelTarget, 8000)) !== null
check('全局快捷键拉起面板', panelOpened)
if (!panelOpened) process.exit(1)

await sleep(400)
await clickClear()
await sleep(300)
const startLength = await evalOn(panelTarget, 'window.petPanel.clipboardHistory().then((list) => list.length)')
check('清空历史生效', startLength === 0, String(startLength))

const samples = ['paste-alpha', 'paste-beta', 'paste-gamma', 'paste-beta', 'paste-delta']
for (const text of samples) {
  setClipboard(text)
  await sleep(900)
}

const history = await evalOn(panelTarget, `window.petPanel.clipboardHistory()`)
check(
  '连续复制按时间倒序且有相邻去重',
  JSON.stringify(history.slice(0, 5).map((entry) => entry.text)) ===
    JSON.stringify(['paste-delta', 'paste-beta', 'paste-gamma', 'paste-beta', 'paste-alpha']),
  history.map((entry) => entry.text).join(','),
)

let persisted = { entries: [] }
try {
  persisted = JSON.parse(readFileSync(HISTORY_FILE, 'utf8'))
} catch {
  persisted = { entries: [] }
}
check(
  '历史持久化到磁盘',
  persisted.entries.length >= 5 && persisted.entries[0].text === 'paste-delta',
)

const filtered = await evalOn(
  panelTarget,
  `(async () => {
    const input = document.querySelector('input[placeholder="搜索历史…"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, 'gamma')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 150))
    return [...document.querySelectorAll('button[title]')]
      .filter((item) => item.title !== '删除这条')
      .map((item) => item.title)
  })()`,
)
check('搜索过滤生效', filtered.length === 1 && filtered[0] === 'paste-gamma', filtered.join(','))

await evalOn(
  panelTarget,
  `(() => {
    const input = document.querySelector('input[placeholder="搜索历史…"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, 'paste-delta')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`,
)
await sleep(200)
await evalOn(panelTarget, `document.querySelectorAll('button[title]')[0].click()`)
await sleep(500)
check('点击条目回贴剪贴板', getClipboard() === 'paste-delta', getClipboard())

await sleep(300)
const panelGone = (await findTarget(panelTarget, 1500)) === null
check('点击后关闭面板', panelGone)

await openPanelViaCommand()
await saveHotkeyInPanel('CommandOrControl+Alt+B')
sendHotkey('ctrl+alt+b')
const customOpened = (await findTarget(panelTarget, 8000)) !== null
check('自定义快捷键生效', customOpened)
if (customOpened) {
  await evalOn(panelTarget, `window.petPanel.closePanel()`)
  await sleep(500)
}
sendHotkey()
check('旧快捷键已释放', (await findTarget(panelTarget, 1500)) === null)

await openPanelViaCommand()
await saveHotkeyInPanel(DEFAULT_HOTKEY)
sendHotkey()
const restoredOpened = (await findTarget(panelTarget, 8000)) !== null
check('恢复默认快捷键后可用', restoredOpened)
if (restoredOpened) {
  await evalOn(panelTarget, `window.petPanel.closePanel()`)
  await sleep(500)
}

try {
  await evalOn(petTarget, `window.petHost.hideToTray()`)
} catch {
  // 隐藏会销毁宠物窗口，CDP 连接随之断开属预期
}
await sleep(800)
sendHotkey()
const panelAfterHide = (await findTarget(panelTarget, 8000)) !== null
check('宠物收进托盘后快捷键仍可用', panelAfterHide)

if (panelAfterHide) {
  await sleep(400)
  const afterHidden = await evalOn(panelTarget, `window.petPanel.clipboardHistory()`)
  check(
    '自身回贴未产生新条目',
    afterHidden.length === history.length && afterHidden[0].text === 'paste-delta',
    afterHidden.map((entry) => entry.text).join(','),
  )
  await evalOn(panelTarget, `window.petPanel.closePanel()`)
}

const failed = results.filter((item) => !item.ok)
console.log(`\nRESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)