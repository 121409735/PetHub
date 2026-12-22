import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { connect, listTargets, panelTarget, petTarget } from './pethub-cdp.mjs'

const CWD = 'D:/Workspace/AiWorkSpace/PetHub'
const ECHO_PORT = 3210
const ECHO = `http://127.0.0.1:${ECHO_PORT}`

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function sendKeys(keys) {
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

function evalPanel(expression) {
  return evalOn(panelTarget, expression)
}

const clickByText = (text) => `
  const button = [...document.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === ${JSON.stringify(text)},
  )
  if (button === undefined) throw new Error('button not found: ' + ${JSON.stringify(text)})
  button.click()
`

async function fillForm({ method, url, body, timeoutMs }) {
  await evalPanel(`(async () => {
    const select = document.querySelector('select[aria-label="请求方法"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
    setter.call(select, ${JSON.stringify(method)})
    select.dispatchEvent(new Event('change', { bubbles: true }))
    const urlInput = document.querySelector('input[placeholder="https://example.com/api"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(urlInput, ${JSON.stringify(url)})
    urlInput.dispatchEvent(new Event('input', { bubbles: true }))
    if (${JSON.stringify(body)} !== null) {
      const bodyTab = [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === 'Body')
      bodyTab.click()
      await new Promise((resolve) => setTimeout(resolve, 80))
      const area = document.querySelector('textarea[placeholder=\\'{"hello":"pethub"}\\']')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, ${JSON.stringify(body)})
      area.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const timeoutInput = document.querySelector('input[aria-label="超时毫秒"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(timeoutInput, ${JSON.stringify(String(timeoutMs))})
    timeoutInput.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
}

async function clickSend() {
  await evalPanel(`(async () => { ${clickByText('发送')} })()`)
}

async function allowDialogOnce() {
  await sleep(1200)
  sendKeys('shift+tab')
  await sleep(150)
  sendKeys('enter')
  await sleep(400)
}

async function allowAndWait(expected, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  let attempts = 0
  while (Date.now() < deadline) {
    const result = await evalPanel(readResult)
    if (expected(result)) return result
    const waited = timeoutMs - (deadline - Date.now())
    if (waited > (attempts + 1) * 4000) {
      attempts += 1
      sendKeys('shift+tab')
      await sleep(150)
      sendKeys('enter')
    }
    await sleep(300)
  }
  return evalPanel(readResult)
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

async function waitResult(predicate, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const result = await evalPanel(readResult)
    if (predicate(result)) return result
    await sleep(250)
  }
  return evalPanel(readResult)
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` | ${detail}`}`)
}

const echoServer = createServer((req, res) => {
  let received = ''
  req.on('data', (chunk) => {
    received += chunk
  })
  req.on('end', () => {
    if (req.url === '/delay') {
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'text/plain' })
        res.end('late')
      }, 2500)
      return
    }
    if (req.url === '/status/500') {
      res.writeHead(500, { 'content-type': 'text/plain' })
      res.end('boom')
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        method: req.method,
        body: received,
        header: req.headers['x-pethub'] ?? null,
      }),
    )
  })
})
await new Promise((resolve) => echoServer.listen(ECHO_PORT, '127.0.0.1', resolve))

const petReady = (await findTarget(petTarget, 5000)) !== null
check('宠物窗口在线', petReady)
if (!petReady) {
  echoServer.close()
  console.log('\nRESULT 1 FAIL（请先重启应用再跑本脚本）')
  process.exit(1)
}

const commandIds = await evalOn(
  petTarget,
  `window.petHost.getCommands().then((list) => list.map((cmd) => cmd.id))`,
)
check('插件命令已注册', commandIds.includes('http-sender:0'), commandIds.join(','))

await evalOn(petTarget, `window.petHost.runCommand('http-sender:0')`)
check('命令拉起面板', (await findTarget(panelTarget, 8000)) !== null)
await sleep(600)
await evalPanel(`(() => { ${clickByText('清空')} })()`)
await sleep(400)

await fillForm({ method: 'POST', url: `${ECHO}/echo`, body: '{"ping":1}', timeoutMs: 5000 })
await clickSend()
await allowDialogOnce()
const echo = await allowAndWait((r) => r.badge !== null || r.error !== null)
check(
  '未声明域名确认后 POST 回显 200',
  echo.badge !== null &&
    echo.badge.startsWith('200') &&
    (echo.body ?? '').includes('"method":"POST"'),
  `${echo.badge ?? ''} ${echo.body ?? echo.error ?? ''}`.slice(0, 80),
)
check(
  '请求体与响应体正确往返',
  (echo.body ?? '').includes('"body":"{\\"ping\\":1}"'),
  (echo.body ?? '').slice(0, 80),
)

await fillForm({ method: 'POST', url: `${ECHO}/echo`, body: null, timeoutMs: 5000 })
await evalPanel(`(async () => {
  const headersTab = [...document.querySelectorAll('[role="tab"]')].find((tab) =>
    tab.textContent?.startsWith('Headers'),
  )
  headersTab.click()
  await new Promise((resolve) => setTimeout(resolve, 120))
  ${clickByText('加一条 header')}
  await new Promise((resolve) => setTimeout(resolve, 80))
  const names = [...document.querySelectorAll('input[placeholder="Header 名"]')]
  const values = [...document.querySelectorAll('input[placeholder="值"]')]
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(names[1], 'X-PetHub')
  names[1].dispatchEvent(new Event('input', { bubbles: true }))
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(values[1], 'hello')
  values[1].dispatchEvent(new Event('input', { bubbles: true }))
})()`)
await sleep(200)
await clickSend()
const withHeader = await waitResult((r) => r.badge !== null || r.error !== null)
check(
  'headers 增删改参与请求',
  (withHeader.body ?? '').includes('"header":"hello"'),
  (withHeader.body ?? withHeader.error ?? '').slice(0, 80),
)

const afterRemove = await evalPanel(`(async () => {
  const deletes = [...document.querySelectorAll('button[aria-label="删除这条 header"]')]
  deletes[1].click()
  await new Promise((resolve) => setTimeout(resolve, 100))
  return document.querySelectorAll('input[placeholder="Header 名"]').length
})()`)
check('header 行可删除', afterRemove === 1, String(afterRemove))

await fillForm({ method: 'GET', url: `${ECHO}/delay`, body: null, timeoutMs: 1000 })
await clickSend()
const timedOut = await waitResult((r) => r.error !== null, 8000)
check(
  '超时错误可读',
  (timedOut.error ?? '').includes('请求超时（1000ms）'),
  (timedOut.error ?? '').slice(0, 80),
)

await fillForm({ method: 'GET', url: `${ECHO}/status/500`, body: null, timeoutMs: 5000 })
await clickSend()
const serverError = await waitResult((r) => r.badge !== null)
check(
  '500 显示状态码与响应体',
  (serverError.badge ?? '').startsWith('500') && serverError.body === 'boom',
  `${serverError.badge ?? ''} ${serverError.body ?? ''}`,
)

await fillForm({ method: 'GET', url: 'http://127.0.0.1:39123', body: null, timeoutMs: 5000 })
await clickSend()
await allowDialogOnce()
const refused = await allowAndWait((r) => r.error !== null)
check(
  '连接被拒绝错误可读',
  (refused.error ?? '').includes('连接被拒绝'),
  (refused.error ?? '').slice(0, 80),
)

await fillForm({
  method: 'GET',
  url: 'http://no-such-host.pethub.test',
  body: null,
  timeoutMs: 5000,
})
await clickSend()
await allowDialogOnce()
const dns = await allowAndWait((r) => r.error !== null)
check(
  '域名解析失败错误可读',
  (dns.error ?? '').includes('域名解析失败'),
  (dns.error ?? '').slice(0, 80),
)

async function closePanelQuiet() {
  try {
    await evalPanel(`window.petPanel.closePanel()`)
  } catch {
    // 关闭面板会销毁窗口，CDP 连接断开属预期
  }
  await sleep(600)
}

await closePanelQuiet()
await evalOn(petTarget, `window.petHost.runCommand('http-sender:0')`)
check('重开面板', (await findTarget(panelTarget, 8000)) !== null)
await sleep(700)
const restored = await evalPanel(`(() => ({
  url: document.querySelector('input[placeholder="https://example.com/api"]').value,
  timeout: document.querySelector('input[aria-label="超时毫秒"]').value,
  method: document.querySelector('select[aria-label="请求方法"]').value,
}))()`)
check(
  '重开面板保留上次填写',
  restored.url === 'http://no-such-host.pethub.test' &&
    restored.timeout === '5000' &&
    restored.method === 'GET',
  JSON.stringify(restored),
)

await closePanelQuiet()
echoServer.close()

const failed = results.filter((item) => !item.ok)
console.log(`\nRESULT ${failed.length === 0 ? 'ALL PASS' : `${failed.length} FAIL`}`)
process.exit(failed.length === 0 ? 0 : 1)
