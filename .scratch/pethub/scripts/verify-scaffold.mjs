import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const CWD = 'D:/Workspace/AiWorkSpace/PetHub'
const PLUGINS_DIR = 'D:/Data/PetHub/plugins'
const PLUGIN_ID = 'scaffold-smoke'
const PLUGIN_DIR = `${PLUGINS_DIR}/${PLUGIN_ID}`
const STORAGE_FILE = `D:/Data/PetHub/plugin-storage/${PLUGIN_ID}.json`
const PLUGIN_NAME = '模板冒烟'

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

const clickButton = (text) => `(() => {
  const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === ${JSON.stringify(text)})
  if (button === undefined) throw new Error('button not found: ' + ${JSON.stringify(text)})
  button.click()
  return true
})()`

const panelText = () => evalPanel(`document.body.innerText`)

async function openPluginPanel() {
  const commands = await evalPet(`window.petHost.getCommands()`)
  const command = commands.find((item) => item.label === PLUGIN_NAME)
  if (command === undefined) return false
  await evalPet(`window.petHost.runCommand(${JSON.stringify(command.id)})`)
  if ((await findTarget(panelTarget, 8000)) === null) return false
  await sleep(700)
  return true
}

async function closePanelQuiet() {
  try {
    await evalPanel(`window.petPanel.closePanel()`)
  } catch {
    // 关闭面板会销毁窗口
  }
  await sleep(400)
}

function readCount() {
  try {
    const parsed = JSON.parse(readFileSync(STORAGE_FILE, 'utf8'))
    return { has: 'count' in parsed, count: parsed.count }
  } catch {
    return { has: false, count: undefined }
  }
}

rmSync(PLUGIN_DIR, { recursive: true, force: true })
rmSync(STORAGE_FILE, { force: true })

const petReady = (await findTarget(petTarget, 5000)) !== null
check('宠物窗口在线', petReady)
if (!petReady) {
  console.log('\nRESULT 1 FAIL（请先启动 dev 应用再跑本脚本）')
  process.exit(1)
}

const startedAt = Date.now()
execFileSync(
  process.execPath,
  ['scripts/create-plugin.mjs', PLUGIN_ID, '--name', PLUGIN_NAME, '--dir', PLUGINS_DIR],
  { cwd: CWD, stdio: 'inherit' },
)
check(
  '一条命令生成模板插件',
  existsSync(`${PLUGIN_DIR}/plugin.json`) && existsSync(`${PLUGIN_DIR}/index.tsx`),
  PLUGIN_DIR,
)

let commandReady = false
for (let i = 0; i < 40; i += 1) {
  const commands = await evalPet(`window.petHost.getCommands()`)
  if (commands.some((item) => item.label === PLUGIN_NAME)) {
    commandReady = true
    break
  }
  await sleep(200)
}
check('宿主热加载模板并注册命令', commandReady)

check('打开模板面板', await openPluginPanel())
const initialText = await panelText()
check(
  '模板面板渲染（Kit Panel/Button）',
  initialText.includes(PLUGIN_NAME) && initialText.includes('已点击 0 次'),
  initialText.slice(0, 60).replace(/\n/g, ' '),
)

await evalPanel(clickButton('点我 +1'))
await sleep(250)
await evalPanel(clickButton('点我 +1'))
await sleep(400)
const afterTwo = await panelText()
const storedTwo = readCount()
check(
  '面板写 storage 并回显',
  afterTwo.includes('已点击 2 次') && storedTwo.count === 2,
  `ui=${afterTwo.includes('已点击 2 次')} storage=${storedTwo.count}`,
)

await evalPanel(clickButton('清零'))
await sleep(400)
const storedReset = readCount()
check('清零移除存储键', !storedReset.has, JSON.stringify(storedReset))

await evalPanel(clickButton('点我 +1'))
await sleep(400)
await closePanelQuiet()
check('重开面板保留 storage 值', await openPluginPanel())
const reopenedText = await panelText()
check(
  '重开后读取持久化次数',
  reopenedText.includes('已点击 1 次'),
  reopenedText.slice(0, 60).replace(/\n/g, ' '),
)

await closePanelQuiet()
const commands = await evalPet(`window.petHost.getCommands()`)
const managerCommand = commands.find((item) => item.pluginId === 'plugin-manager')
await evalPet(`window.petHost.runCommand(${JSON.stringify(managerCommand.id)})`)
await sleep(800)
const listed = await evalPanel(`window.petPanel.plugins.list()`)
const entry = listed.find((item) => item.id === PLUGIN_ID)
check(
  '插件管理器列表展示模板插件',
  entry !== undefined && entry.name === PLUGIN_NAME && entry.status === 'loaded' && entry.enabled,
  JSON.stringify(entry ?? null),
)

await evalPanel(`window.petPanel.plugins.setEnabled(${JSON.stringify(PLUGIN_ID)}, false)`)
await sleep(500)
const disabledEntry = (await evalPanel(`window.petPanel.plugins.list()`)).find(
  (item) => item.id === PLUGIN_ID,
)
const commandsWhenDisabled = await evalPet(`window.petHost.getCommands()`)
check(
  '管理器禁用与 json-pretty 行为一致',
  disabledEntry?.status === 'disabled' &&
    !commandsWhenDisabled.some((item) => item.label === PLUGIN_NAME),
  `status=${disabledEntry?.status}`,
)

await evalPanel(`window.petPanel.plugins.setEnabled(${JSON.stringify(PLUGIN_ID)}, true)`)
await sleep(600)
const reenabledEntry = (await evalPanel(`window.petPanel.plugins.list()`)).find(
  (item) => item.id === PLUGIN_ID,
)
const commandsWhenEnabled = await evalPet(`window.petHost.getCommands()`)
check(
  '重新启用后命令恢复',
  reenabledEntry?.status === 'loaded' &&
    commandsWhenEnabled.some((item) => item.label === PLUGIN_NAME),
  `status=${reenabledEntry?.status}`,
)

await closePanelQuiet()
const elapsedMs = Date.now() - startedAt
console.log(
  `\n实测耗时（脚本自动化：生成→热加载→开面板→写/读 storage→启停校验）：${(elapsedMs / 1000).toFixed(1)} 秒`,
)

rmSync(PLUGIN_DIR, { recursive: true, force: true })
rmSync(STORAGE_FILE, { force: true })
await sleep(400)

const failed = results.filter((item) => !item.ok)
console.log(`RESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)
