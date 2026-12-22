import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileSync as writeShot } from 'node:fs'
import { connect, listTargets, petTarget, panelTarget } from './pethub-cdp.mjs'

const AVATARS = 'D:/Data/PetHub/avatars'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` :: ${JSON.stringify(detail)}` : ''}`)
}

const waitTarget = async (predicate, label) => {
  for (let i = 0; i < 100; i += 1) {
    try {
      const target = (await listTargets()).find((t) => t.type === 'page' && predicate(t))
      if (target) return target
    } catch {}
    await sleep(300)
  }
  throw new Error(`未找到窗口：${label}`)
}

const shot = async (client, name) => {
  const { data } = await client.send('Page.captureScreenshot', { format: 'png' })
  writeShot(`D:/Workspace/AiWorkSpace/PetHub/.scratch/pethub/shots/${name}`, Buffer.from(data, 'base64'))
}

function crc32(data) {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i]
    for (let k = 0; k < 8; k += 1) crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const raw = Buffer.from(entry.data, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc32(raw), 14)
    local.writeUInt32LE(raw.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, raw)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc32(raw), 16)
    central.writeUInt32LE(raw.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)
    offset += 30 + name.length + raw.length
  }
  const cd = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, eocd])
}

const manifest = (id, name, w, h) =>
  JSON.stringify({
    schemaVersion: 1,
    id,
    name,
    version: '1.0.0',
    renderer: 'square',
    size: { width: w, height: h },
    anchor: { x: 0.5, y: 1 },
  })

// 清理上次残留
for (const name of ['watch-test', 'zip-test', 'broken.zip.failed']) {
  rmSync(join(AVATARS, name), { recursive: true, force: true })
}

const pet = await waitTarget(petTarget, '宠物窗')
await sleep(2500)
const petClient = await connect(pet)
const commands = JSON.parse(await petClient.evaluate('window.petHost.getCommands().then((c) => JSON.stringify(c))'))
const switcher = commands.find((c) => c.label === '切换形象' || c.name === '切换形象')
if (!switcher) throw new Error('缺少切换形象命令')
await petClient.evaluate(`window.petHost.runCommand(${JSON.stringify(switcher.id)})`)
const panelTargetItem = await waitTarget(panelTarget, '面板窗')
const panel = await connect(panelTargetItem)
await sleep(900)

const petState = async () =>
  JSON.parse(await petClient.evaluate('window.petHost.getAvatarState().then((s) => JSON.stringify(s))'))
const panelText = () => panel.evaluate('document.body.innerText')
const panelList = async () =>
  JSON.parse(await panel.evaluate('window.petPanel.avatar.list().then((l) => JSON.stringify(l))'))

// 1. 放入文件夹 → 面板自动刷新
const watchDir = join(AVATARS, 'watch-test')
mkdirSync(watchDir, { recursive: true })
writeFileSync(join(watchDir, 'avatar.json'), manifest('watch-test', '监视文件夹形象', 150, 140), 'utf8')
await sleep(1600)
const text1 = await panelText()
const list1 = await panelList()
check('文件夹放入后切换器自动出现（无需点刷新）', text1.includes('监视文件夹形象'), list1.map((a) => a.id))
check('新文件夹形象可用', list1.find((a) => a.id === 'watch-test')?.available === true)
await shot(panel, '026-folder-panel.png')

// 2. 放入 zip → 自动解包并出现在切换器
const zipPath = join(AVATARS, 'zip-test.zip')
writeFileSync(
  zipPath,
  buildZip([{ name: 'zip-test/avatar.json', data: manifest('zip-test', '压缩包形象', 160, 150) }]),
)
await sleep(2000)
const text2 = await panelText()
const list2 = await panelList()
check('zip 放入后自动解包出现在切换器', text2.includes('压缩包形象') && list2.some((a) => a.id === 'zip-test'))
check('原 zip 文件已移除', !existsSync(zipPath) && existsSync(join(AVATARS, 'zip-test', 'avatar.json')))
await shot(panel, '026-zip-panel.png')

// 3. 坏 zip → 改名 .failed 并记录可见错误
writeFileSync(join(AVATARS, 'broken.zip'), 'not a zip', 'utf8')
await sleep(1800)
const errors = JSON.parse(await panel.evaluate('window.petPanel.plugins.errors().then((e) => JSON.stringify(e))'))
const zipError = errors.find((e) => e.pluginId === 'avatar:zip:broken.zip')
check('坏 zip 改名 .failed', !existsSync(join(AVATARS, 'broken.zip')) && existsSync(join(AVATARS, 'broken.zip.failed')))
check('坏 zip 错误进插件管理器', Boolean(zipError && zipError.message.includes('不是有效的 zip')), zipError)

// 4. 应用文件夹导入的形象
await panel.evaluate(`window.petPanel.avatar.activate('watch-test')`)
await sleep(1500)
const s1 = await petState()
check('watch-test 应用成功', s1.active?.id === 'watch-test', s1.active?.id)
const size1 = JSON.parse(await petClient.evaluate('JSON.stringify({ w: innerWidth, h: innerHeight })'))
check('宠物窗 150×140', size1.w === 150 && size1.h === 140, size1)
await shot(petClient, '026-active-square.png')

// 5. 激活中删除形象包 → 自动回退 + 面板 toast 提示
rmSync(watchDir, { recursive: true, force: true })
let toastText = ''
const deadline = Date.now() + 3500
while (Date.now() < deadline) {
  const t = await panel.evaluate(
    `(() => { const el = document.querySelector('.panel-toast'); return el ? el.textContent : '' })()`,
  )
  if (t) {
    toastText = t
    break
  }
  await sleep(120)
}
await shot(panel, '026-fallback-toast.png')
const s2 = await petState()
const size2 = JSON.parse(await petClient.evaluate('JSON.stringify({ w: innerWidth, h: innerHeight })'))
const errors2 = JSON.parse(await panel.evaluate('window.petPanel.plugins.errors().then((e) => JSON.stringify(e))'))
const list3 = await panelList()
check('删除激活包后回退 builtin-atlas', s2.active?.id === 'builtin-atlas', s2.active?.id)
check('尺寸恢复 128×128', size2.w === 128 && size2.h === 128, size2)
check('面板 toast 提示回退原因', toastText.includes('watch-test') && toastText.includes('已回退内置形象'), toastText)
check('管理器记录 avatar:watch-test', errors2.some((e) => e.pluginId === 'avatar:watch-test'))
check('列表移除已删除形象', !list3.some((a) => a.id === 'watch-test'))
await sleep(600)
await shot(panel, '026-after-delete.png')

// 清理：删除 zip-test（当前非激活，不应触发回退）
rmSync(join(AVATARS, 'zip-test'), { recursive: true, force: true })
rmSync(join(AVATARS, 'broken.zip.failed'), { force: true })
await sleep(1200)
const s3 = await petState()
check('删除非激活包不影响当前形象', s3.active?.id === 'builtin-atlas')

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
petClient.close()
panel.close()
process.exit(failed.length === 0 ? 0 : 1)