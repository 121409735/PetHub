import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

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

async function openPalette() {
  const commands = await evalPet(`window.petHost.getCommands()`)
  const command = commands.find((item) => item.label === '命令面板')
  if (command === undefined) throw new Error('command not found: 命令面板')
  await evalPet(`window.petHost.runCommand(${JSON.stringify(command.id)})`)
  if ((await findTarget(panelTarget, 8000)) === null) throw new Error('palette panel did not open')
  await sleep(900)
}

async function waitPanelClosed(timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const targets = await listTargets().catch(() => [])
    if (!targets.some((item) => item.type === 'page' && panelTarget(item))) return true
    await sleep(150)
  }
  return false
}

const setSearch = (text) => `(() => {
  const input = document.querySelector('input')
  if (!input) throw new Error('search input not found')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, ${JSON.stringify(text)})
  input.dispatchEvent(new Event('input', { bubbles: true }))
  return true
})()`

const readKeys = `[...document.querySelectorAll('button[role="option"]')].map(
  (item) => item.getAttribute('data-palette-key'),
)`

const clickRow = (key) => `(() => {
  const button = document.querySelector('button[role="option"][data-palette-key=${JSON.stringify(key)}]')
  if (!button) throw new Error('row not found: ' + ${JSON.stringify(key)})
  button.click()
  return true
})()`

const canvasHash = `(() => {
  const c = document.querySelector('canvas')
  if (!c) return null
  const ctx = c.getContext('2d')
  const { data } = ctx.getImageData(0, 0, c.width, c.height)
  let hash = 0
  for (let i = 0; i < data.length; i += 17) hash = (hash * 31 + data[i]) % 1000000007
  return hash
})()`

const petReady = (await findTarget(petTarget, 5000)) !== null
check('宠物窗口在线', petReady)
if (!petReady) {
  console.log('\nRESULT FAIL（请先启动 dev 应用再跑本脚本）')
  process.exit(1)
}

const commands = await evalPet(`window.petHost.getCommands()`)
check(
  '右键菜单/命令列表未被动作命令污染',
  commands.every((item) => item.label !== '吃东西' && item.label !== '听音乐'),
  `commands=${commands.length}`,
)

// 1. 打开命令面板，动作分组与条目可见
await openPalette()
const bodyText = await evalPanel(`document.body.innerText`)
check('面板展示动作分组与条目', bodyText.includes('动作 · 生活') && bodyText.includes('吃东西'))
check('面板展示生活场景动作', bodyText.includes('听音乐') && bodyText.includes('打游戏'))
const allKeys = await evalPanel(readKeys)
const actionKeys = allKeys.filter((key) => key?.startsWith('act:'))
check(
  '条目数 = 宿主命令 + 23 个动作',
  allKeys.length === commands.length + 23 && actionKeys.length === 23,
  `rows=${allKeys.length} actions=${actionKeys.length} commands=${commands.length}`,
)

// 2. 搜索：名称 / 场景 / 说明
await evalPanel(setSearch('音乐'))
await sleep(300)
const musicKeys = await evalPanel(readKeys)
check(
  '按名称搜索「音乐」只命中听音乐',
  musicKeys.length === 1 && musicKeys[0] === 'act:listenMusic',
  JSON.stringify(musicKeys),
)

await evalPanel(setSearch('奶茶'))
await sleep(300)
const teaKeys = await evalPanel(readKeys)
check(
  '按场景搜索「奶茶」命中喝饮品',
  teaKeys.length === 1 && teaKeys[0] === 'act:drink',
  JSON.stringify(teaKeys),
)

await evalPanel(setSearch('久坐'))
await sleep(300)
const sitKeys = await evalPanel(readKeys)
check(
  '按场景搜索「久坐」命中打哈欠',
  sitKeys.length === 1 && sitKeys[0] === 'act:yawn',
  JSON.stringify(sitKeys),
)

await evalPanel(setSearch('摸鱼'))
await sleep(300)
const fishKeys = await evalPanel(readKeys)
check(
  '按说明搜索「摸鱼」命中听音乐',
  fishKeys.includes('act:listenMusic'),
  JSON.stringify(fishKeys),
)

// 3. 触发循环动作：面板关闭后动作保持
await evalPanel(setSearch('听音乐'))
await sleep(300)
const hashBefore = await evalPet(canvasHash)
await evalPanel(clickRow('act:listenMusic'))
const closed1 = await waitPanelClosed()
await sleep(600)
const emote1 = await evalPet(`window.petHost.getEmote()`)
check('选择动作后面板关闭', closed1)
check('循环动作在面板关闭后保持', emote1 === 'listenMusic', `emote=${emote1}`)
await sleep(500)
const hashAfter = await evalPet(canvasHash)
check('宠物画面切换为听音乐帧', hashAfter !== hashBefore, `${hashBefore} -> ${hashAfter}`)

// 4. 再选另一个动作：覆盖前一个
await openPalette()
await evalPanel(setSearch('吃'))
await sleep(300)
const eatKeys = await evalPanel(readKeys)
check('搜索「吃」命中吃东西', eatKeys.includes('act:eat'), JSON.stringify(eatKeys))
await evalPanel(clickRow('act:eat'))
await waitPanelClosed()
await sleep(500)
const emote2 = await evalPet(`window.petHost.getEmote()`)
check('再次选择动作会替换当前动作', emote2 === 'eat', `emote=${emote2}`)

// 5. 选择「待机」清除覆盖
await openPalette()
await evalPanel(setSearch('待机'))
await sleep(300)
const idleKeys = await evalPanel(readKeys)
check('搜索「待机」可找到待机入口', idleKeys.includes('act:idle'), JSON.stringify(idleKeys))
await evalPanel(clickRow('act:idle'))
await waitPanelClosed()
await sleep(500)
const emote3 = await evalPet(`window.petHost.getEmote()`)
check('选择「待机」恢复默认待机', emote3 === null, `emote=${emote3}`)

// 6. 非循环动作播完自动复原
await openPalette()
await evalPanel(setSearch('庆祝'))
await sleep(300)
await evalPanel(clickRow('act:celebrate'))
await waitPanelClosed()
await sleep(300)
const emote4 = await evalPet(`window.petHost.getEmote()`)
check('非循环动作触发后先展示', emote4 === 'celebrate', `emote=${emote4}`)
await sleep(2200)
const emote5 = await evalPet(`window.petHost.getEmote()`)
check('非循环动作播完自动回到待机', emote5 === null, `emote=${emote5}`)

const failed = results.filter((item) => !item.ok)
console.log(
  `\nRESULT ${results.length - failed.length}/${results.length} ${failed.length === 0 ? 'PASS' : 'FAIL'}`,
)
process.exit(failed.length === 0 ? 0 : 1)
