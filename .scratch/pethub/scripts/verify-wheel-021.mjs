import { readFileSync, writeFileSync } from 'node:fs'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail)}` : ''}`)
}

const SETTINGS = 'D:/Data/PetHub/settings.json'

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
  try {
    const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(
      `D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`,
      Buffer.from(data, 'base64'),
    )
  } catch (err) {
    console.log(`WARN 截图失败 ${name} :: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const pet = await waitTarget(petTarget, '宠物窗')
const client = await connect(pet)
for (let i = 0; i < 40; i += 1) {
  const ready = await client.evaluate('typeof window.petHost !== "undefined"')
  if (ready === true) break
  await sleep(250)
}

const evalJson = async (expression) =>
  JSON.parse(await client.evaluate(`JSON.stringify(${expression})`))

const waitFor = async (expression, label, timeoutMs = 3000) => {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if ((await client.evaluate(expression)) === true) return true
    await sleep(50)
  }
  throw new Error(`等待超时：${label}`)
}

const isOpen = () =>
  client.evaluate("document.querySelector('.pet-wheel, .pet-menu') !== null")

const openMenu = async () => {
  for (let i = 0; i < 20 && (await isOpen()); i += 1) await sleep(100)
  await client.evaluate(`(() => {
    const canvas = document.querySelector('.pet-canvas')
    const rect = canvas.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    document.dispatchEvent(new MouseEvent('contextmenu', {
      clientX: x, clientY: y, button: 2, buttons: 2, bubbles: true, cancelable: true,
    }))
  })()`)
  await waitFor("document.querySelector('.pet-wheel, .pet-menu') !== null", '菜单打开')
  await sleep(320)
}

const clickAt = async (x, y) => {
  await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await client.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await client.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

const key = async (keyName) => {
  await client.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {
    key: ${JSON.stringify(keyName)}, bubbles: true, cancelable: true,
  }))`)
}

const commands = JSON.parse(
  await client.evaluate('window.petHost.getCommands().then((c) => JSON.stringify(c))'),
)
const style0 = await client.evaluate('window.petHost.getMenuStyle()')
check('默认菜单样式为 wheel', style0 === 'wheel', style0)
check('插件命令数量 > 8（触发收纳）', commands.length > 8, commands.length)

// 1. 右键打开轮盘
await openMenu()
const wheelInfo = await evalJson(`(() => {
  const root = document.querySelector('.pet-wheel')
  if (!root) return null
  const rect = root.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const items = [...root.querySelectorAll('.petui-radial-item')].map((el) => {
    const r = el.getBoundingClientRect()
    const ix = r.left + r.width / 2
    const iy = r.top + r.height / 2
    return {
      label: el.getAttribute('aria-label'),
      kind: el.dataset.itemKind,
      dist: Math.round(Math.hypot(ix - cx, iy - cy)),
      anim: getComputedStyle(el).animationName,
    }
  })
  return { width: rect.width, height: rect.height, items }
})()`)
check('轮盘打开且尺寸为 360×360', wheelInfo?.width === 360 && wheelInfo?.height === 360, wheelInfo)
check('轮盘槽位总数为 12', wheelInfo?.items.length === 12, wheelInfo?.items.length)
check(
  '槽位等距分布在 128px 圆环上',
  wheelInfo?.items.every((item) => Math.abs(item.dist - 128) <= 2),
  wheelInfo?.items.map((item) => item.dist),
)
check(
  '包含 7 条命令 + 更多收纳 + 4 个固定动作',
  wheelInfo?.items.filter((i) => i.kind === 'command').length === 7 &&
    wheelInfo?.items.filter((i) => i.kind === 'overflow').length === 1 &&
    wheelInfo?.items.filter((i) => i.kind === 'action').length === 4,
  wheelInfo?.items.filter((i) => i.kind === 'overflow').map((i) => i.label),
)
check(
  '弹入动画为 spring 曲线',
  wheelInfo?.items.every((item) => item.anim.includes('petui-radial-in')),
  wheelInfo?.items[0]?.anim,
)
await shot(client, 'wheel-open.png')

// 2. 键盘方向键高亮第一项
await key('ArrowRight')
await sleep(60)
const activeLabel = await client.evaluate(
  "document.querySelector('.petui-radial-item--active')?.getAttribute('aria-label') ?? null",
)
check('方向键可高亮轮盘项', activeLabel !== null, activeLabel)

// 3. 溢出项进入搜索面板 + 搜索过滤
await client.evaluate(`(() => {
  const el = document.querySelector('[data-item-kind="overflow"]')
  el.click()
})()`)
await waitFor("document.querySelector('.pet-wheel__search') !== null", '搜索面板')
await sleep(120)
const searchInfo = await evalJson(`(() => {
  const input = document.querySelector('.pet-wheel__search-input')
  return {
    focused: document.activeElement === input,
    count: document.querySelectorAll('.pet-wheel__result').length,
  }
})()`)
check('更多项打开搜索面板并自动聚焦', searchInfo.focused, searchInfo)
check('搜索面板列出全部插件命令', searchInfo.count === commands.length, searchInfo.count)
await shot(client, 'wheel-search.png')
await client.evaluate(`(() => {
  const input = document.querySelector('.pet-wheel__search-input')
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input, '翻译')
  input.dispatchEvent(new Event('input', { bubbles: true }))
})()`)
await sleep(120)
const filteredLabels = await evalJson(
  "[...document.querySelectorAll('.pet-wheel__result-label')].map((el) => el.textContent)",
)
check(
  '输入关键字后过滤结果',
  filteredLabels.length >= 1 && filteredLabels.every((label) => label.includes('翻译')),
  filteredLabels,
)
await key('Escape')
await sleep(80)
const searchClosed = await client.evaluate(
  "document.querySelector('.pet-wheel__search') === null && document.querySelector('.pet-wheel') !== null",
)
check('搜索中 Esc 先关闭搜索回到轮盘', searchClosed === true)

// 4. Esc 收起动效
await key('Escape')
await sleep(30)
const closingClass = await client.evaluate(
  "document.querySelector('.pet-wheel')?.classList.contains('pet-wheel--closing') ?? false",
)
check('收起时先播放 closing 动效', closingClass === true)
await waitFor("document.querySelector('.pet-wheel') === null", '轮盘收起')
check('动效结束后轮盘移除', true)

// 5. 输入文字直接打开搜索（键盘过滤）
await openMenu()
await key('h')
await sleep(150)
const typedInfo = await evalJson(`(() => {
  const input = document.querySelector('.pet-wheel__search-input')
  return {
    open: input !== null,
    value: input?.value ?? null,
    labels: [...document.querySelectorAll('.pet-wheel__result-label')].map((el) => el.textContent),
  }
})()`)
check(
  '轮盘打开时直接输入文字进入搜索',
  typedInfo.open && typedInfo.value?.toLowerCase() === 'h' && typedInfo.labels.length >= 1,
  typedInfo,
)
await key('Escape')
await sleep(80)
await key('Escape')
await waitFor("document.querySelector('.pet-wheel') === null", '轮盘收起 2')

// 6. 点击命令执行（打开 Echo 面板 → 轮盘收起并弹出面板）
await openMenu()
const echoClicked = await client.evaluate(`(() => {
  const items = [...document.querySelectorAll('.petui-radial-item')]
  const target = items.find((el) => el.getAttribute('aria-label') === '打开 Echo 面板')
  if (!target) return false
  target.click()
  return true
})()`)
await sleep(700)
const wheelGoneAfterClick = await client.evaluate("document.querySelector('.pet-wheel') === null")
const panelInfo = (await listTargets()).find((t) => t.type === 'page' && panelTarget(t))
check('点击轮盘命令后收起并执行', echoClicked && wheelGoneAfterClick && panelInfo !== undefined, {
  echoClicked,
  wheelGoneAfterClick,
  panel: panelInfo?.url ?? null,
})
if (panelInfo !== undefined) {
  const panelClient = await connect(panelInfo)
  await panelClient.evaluate('window.petPanel.closePanel()')
  panelClient.close()
  await sleep(600)
}
await waitFor("document.querySelector('.pet-bubble') === null", '气泡消失', 3000)

// 7. 空角落点击收起
await openMenu()
await clickAt(6, 6)
await sleep(30)
const cornerClosing = await client.evaluate(
  "document.querySelector('.pet-wheel')?.classList.contains('pet-wheel--closing') ?? false",
)
check('点击空白区域触发收起动效', cornerClosing === true)
await waitFor("document.querySelector('.pet-wheel') === null", '空白收起')

// 8. 切换到竖排菜单并持久化，再切回轮盘
await openMenu()
const styleAction = await client.evaluate(`(() => {
  const items = [...document.querySelectorAll('.petui-radial-item')]
  const target = items.find((el) => el.getAttribute('aria-label') === '切换竖排')
  if (!target) return false
  target.click()
  return true
})()`)
await sleep(420)
await waitFor("document.querySelector('.pet-wheel') === null", '轮盘关闭')
const style1 = await client.evaluate('window.petHost.getMenuStyle()')
const saved1 = JSON.parse(readFileSync(SETTINGS, 'utf8')).menuStyle
check('轮盘内可切到竖排菜单并写入设置', styleAction && style1 === 'vertical' && saved1 === 'vertical', {
  style1,
  saved1,
})
await openMenu()
const verticalInfo = await evalJson(`(() => {
  const menu = document.querySelector('.pet-menu')
  if (!menu) return null
  return [...menu.querySelectorAll('.pet-menu__label')].map((el) => el.textContent)
})()`)
check(
  '竖排菜单正常显示且含切换入口',
  verticalInfo !== null &&
    verticalInfo.includes('切换轮盘菜单') &&
    commands.every((cmd) => verticalInfo.includes(cmd.label)),
  verticalInfo,
)
await shot(client, 'wheel-vertical.png')
await client.evaluate(`(() => {
  const labels = [...document.querySelectorAll('.pet-menu__item')]
  labels.find((el) => el.textContent.includes('切换轮盘菜单'))?.click()
})()`)
await sleep(420)
await waitFor("document.querySelector('.pet-menu') === null", '竖排关闭')
const style2 = await client.evaluate('window.petHost.getMenuStyle()')
const saved2 = JSON.parse(readFileSync(SETTINGS, 'utf8')).menuStyle
check('竖排菜单可切回轮盘并写入设置', style2 === 'wheel' && saved2 === 'wheel', {
  style2,
  saved2,
})
await openMenu()
const backToWheel = await client.evaluate("document.querySelector('.pet-wheel') !== null")
check('切回后右键仍显示轮盘', backToWheel === true)
await key('Escape')
await waitFor("document.querySelector('.pet-wheel') === null", '最终关闭')

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} PASS`)
client.close()
process.exit(failed.length === 0 ? 0 : 1)
