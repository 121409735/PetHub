import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const BUILD_DIR = 'D:/Data/PetHub/plugin-build/json-pretty-user'
const USER_PLUGIN_ID = 'json-pretty-user'
const COMMAND_LABEL = '美化 JSON'
const SHOT = 'D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/cwd-fix-installed.png'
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

async function closePanelQuiet() {
  try {
    await evalPanel(`window.petPanel.closePanel()`)
  } catch {
    // 关闭面板会销毁窗口
  }
  await sleep(400)
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

const pet = await findTarget(petTarget, 5000)
check('宠物窗口在线', pet !== null)
if (pet === null) {
  console.log('\nRESULT 1 FAIL（请先启动安装版并带 --remote-debugging-port=9222）')
  process.exit(1)
}
check('页面来自 asar 安装包', (pet.url ?? '').includes('app.asar'), pet.url)

let built = false
for (let i = 0; i < 75; i += 1) {
  if (existsSync(`${BUILD_DIR}/index.cjs`) && existsSync(`${BUILD_DIR}/panel.js`)) {
    built = true
    break
  }
  await sleep(200)
}
check('用户插件在非仓库 cwd 下编译成功', built, BUILD_DIR)

const commands = await evalPet(`window.petHost.getCommands()`)
const userCommand = commands.find(
  (item) => item.pluginId === USER_PLUGIN_ID && item.label === COMMAND_LABEL,
)
check('用户插件命令已注册', userCommand !== undefined, userCommand?.id ?? '未找到')

const manager = commands.find((item) => item.pluginId === 'plugin-manager')
await evalPet(`window.petHost.runCommand(${JSON.stringify(manager.id)})`)
await sleep(800)
const listed = await evalPanel(`window.petPanel.plugins.list()`)
const missing = BUILTIN_IDS.filter((id) => {
  const entry = listed.find((item) => item.id === id)
  return entry === undefined || entry.status !== 'loaded'
})
check(
  '8 个内置插件重新可编译加载',
  missing.length === 0,
  missing.length === 0 ? `${listed.length} 项` : `缺失=${missing.join(',')}`,
)
const userEntry = listed.find((item) => item.id === USER_PLUGIN_ID)
check('用户插件在管理器中显示已加载', userEntry?.status === 'loaded', userEntry?.status ?? '未找到')
await closePanelQuiet()

await evalPet(`window.petHost.runCommand(${JSON.stringify(userCommand.id)})`)
const panelReady = (await findTarget(panelTarget, 8000)) !== null
check('用户插件面板可打开', panelReady)
if (panelReady) {
  await sleep(600)
  const text = await evalPanel(`document.body.innerText`)
  check('面板渲染出 JSON 美化界面', text.includes('结果') && text.includes('美化'))
  await closePanelQuiet()
}

mkdirSync('D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots', { recursive: true })
const shotClient = await connect(pet)
const { data } = await shotClient.send('Page.captureScreenshot', { format: 'png' })
shotClient.close()
writeFileSync(SHOT, Buffer.from(data, 'base64'))
check('安装版宠物截图', existsSync(SHOT), SHOT)

const failed = results.filter((item) => !item.ok)
console.log(`RESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)