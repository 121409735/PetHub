import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const CWD = 'D:/Workspace/AiWorkSpace/PetHub'
const PLUGINS_DIR = 'D:/Data/PetHub/plugins'
const PLUGIN_ID = 'install-probe'
const PLUGIN_DIR = `${PLUGINS_DIR}/${PLUGIN_ID}`
const STORAGE_FILE = `D:/Data/PetHub/plugin-storage/${PLUGIN_ID}.json`
const PLUGIN_NAME = '安装验证探针'
const NOTIFY_LABEL = '发系统通知'
const SHOT = 'D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/018-installed.png'
const BUILTIN_IDS = [
  'avatar-switcher',
  'clipboard-history',
  'echo',
  'http-sender',
  'json-pretty',
  'live2d-avatar',
  'plugin-manager',
  'pomodoro',
]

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

function sendHotkey(keys = 'ctrl+shift+v') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      '.scratch/pethub/scripts/keys.ps1',
      '-keys',
      keys,
    ],
    { cwd: CWD, stdio: 'inherit' },
  )
}

async function closePanelQuiet() {
  try {
    await evalPanel(`window.petPanel.closePanel()`)
  } catch {
    // 关闭面板会销毁窗口
  }
  await sleep(400)
}

async function openManager() {
  const commands = await evalPet(`window.petHost.getCommands()`)
  const manager = commands.find((item) => item.pluginId === 'plugin-manager')
  await evalPet(`window.petHost.runCommand(${JSON.stringify(manager.id)})`)
  await sleep(800)
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

rmSync(PLUGIN_DIR, { recursive: true, force: true })
rmSync(STORAGE_FILE, { force: true })

const pet = await findTarget(petTarget, 5000)
check('宠物窗口在线', pet !== null)
if (pet === null) {
  console.log('\nRESULT 1 FAIL（请先启动安装版并带 --remote-debugging-port=9222）')
  process.exit(1)
}
check('页面来自 asar 安装包', (pet.url ?? '').includes('app.asar'), pet.url)

await openManager()
const listed = await evalPanel(`window.petPanel.plugins.list()`)
const missing = BUILTIN_IDS.filter((id) => {
  const entry = listed.find((item) => item.id === id)
  return entry === undefined || entry.status !== 'loaded'
})
check(
  '8 个内置插件随包加载',
  missing.length === 0 && listed.filter((item) => BUILTIN_IDS.includes(item.id)).length === 8,
  missing.length === 0 ? `${listed.length} 项` : `缺失=${missing.join(',')}`,
)
await closePanelQuiet()

execFileSync(
  process.execPath,
  ['scripts/create-plugin.mjs', PLUGIN_ID, '--name', PLUGIN_NAME, '--dir', PLUGINS_DIR],
  { cwd: CWD, stdio: 'inherit' },
)

const probeSource = readFileSync(`${PLUGIN_DIR}/index.tsx`, 'utf8').replace(
  '  },\n  panels: {',
  `    pet.command(${JSON.stringify(NOTIFY_LABEL)}, {
      icon: 'bell',
      run: () => {
        pet.notify('安装版验证', '015 系统通知通道正常')
        void pet.storage.set('notified', 'yes')
      },
    })
  },
  panels: {`,
)
writeFileSync(`${PLUGIN_DIR}/index.tsx`, probeSource)

let commandReady = false
for (let i = 0; i < 50; i += 1) {
  const commands = await evalPet(`window.petHost.getCommands()`)
  if (commands.some((item) => item.label === PLUGIN_NAME)) {
    commandReady = true
    break
  }
  await sleep(200)
}
check('用户插件目录放入即热加载', commandReady, PLUGIN_DIR)

const commands = await evalPet(`window.petHost.getCommands()`)
const probeCommand = commands.find((item) => item.label === PLUGIN_NAME)
await evalPet(`window.petHost.runCommand(${JSON.stringify(probeCommand.id)})`)
const panelReady = (await findTarget(panelTarget, 8000)) !== null
check('探针面板打开', panelReady)
await sleep(600)
await evalPanel(`(() => {
  const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === '点我 +1')
  button.click()
  return true
})()`)
await sleep(600)
const panelText = await evalPanel(`document.body.innerText`)
let stored = {}
try {
  stored = JSON.parse(readFileSync(STORAGE_FILE, 'utf8'))
} catch {
  stored = {}
}
check(
  '安装版插件写读 storage 正常',
  panelText.includes('已点击 1 次') && stored.count === 1,
  `count=${stored.count}`,
)
await closePanelQuiet()

const notifyCommand = commands.find((item) => item.label === NOTIFY_LABEL)
await evalPet(`window.petHost.runCommand(${JSON.stringify(notifyCommand.id)})`)
await sleep(800)
let notified = {}
try {
  notified = JSON.parse(readFileSync(STORAGE_FILE, 'utf8'))
} catch {
  notified = {}
}
check('015 系统通知通道可调用', notified.notified === 'yes', JSON.stringify(notified))

sendHotkey()
const hotkeyOpened = (await findTarget(panelTarget, 8000)) !== null
check('013 全局快捷键拉起面板', hotkeyOpened)
if (hotkeyOpened) {
  await sleep(600)
  const text = await evalPanel(`document.body.innerText`)
  check('快捷键面板为剪贴板历史', text.includes('剪贴板'), text.slice(0, 40).replace(/\n/g, ' '))
  await closePanelQuiet()
}

const isolated =
  !existsSync(`${process.env.APPDATA}/PetHub`) && !existsSync(`${process.env.LOCALAPPDATA}/PetHub`)
check('AppData 无 PetHub 残留', isolated)
check('运行数据落在 D:\\Data\\PetHub', existsSync('D:/Data/PetHub/plugin-storage'))

mkdirSync('D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots', { recursive: true })
const shotClient = await connect(pet)
const { data } = await shotClient.send('Page.captureScreenshot', { format: 'png' })
shotClient.close()
writeFileSync(SHOT, Buffer.from(data, 'base64'))
check('安装版宠物截图', existsSync(SHOT), SHOT)

rmSync(PLUGIN_DIR, { recursive: true, force: true })
rmSync(STORAGE_FILE, { force: true })
await sleep(400)

const failed = results.filter((item) => !item.ok)
console.log(`RESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)
