import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import {
  blit,
  cutoutWhiteBg,
  decodePng,
  encodePng,
  flipH,
  PALETTE,
  quantizeToPalette,
  resizeArea,
  trim,
} from './pet-sheet-lib.mjs'
import { listSkinIds, loadSkinMeta, ROOT, skinOutDir, skinPosesDir } from './pet-skin-lib.mjs'

const POSES = `${ROOT}assets/pet/poses`
const OUT_DIR = `${ROOT}apps/shell/src/renderer/src/assets/avatars/builtin-atlas`
const catalog = JSON.parse(readFileSync(`${ROOT}assets/pet/actions.json`, 'utf8'))

const sheetMeta = catalog.sheet
const FRAME = sheetMeta.frameWidth
const COLS = sheetMeta.columns
const ROWS = sheetMeta.rows
const CENTER_X = sheetMeta.centerX
const FOOT_Y = sheetMeta.footY

function loadPose(posesDir, entry) {
  const raw = decodePng(readFileSync(`${posesDir}/${entry.file}`))
  const img = trim(cutoutWhiteBg(raw))
  return entry.flipH === true ? flipH(img) : img
}

function placeFrame(sheet, sheetW, sheetH, slot, img, maxW, maxH) {
  const scale = Math.min(maxW / img.width, maxH / img.height, 1)
  const dw = Math.max(1, Math.round(img.width * scale))
  const dh = Math.max(1, Math.round(img.height * scale))
  const resized = resizeArea(img, dw, dh)
  const col = slot % COLS
  const row = Math.floor(slot / COLS)
  const ox = col * FRAME + Math.round(CENTER_X - dw / 2)
  const oy = row * FRAME + Math.round(FOOT_Y - dh)
  blit(sheet, sheetW, sheetH, resized, ox, oy)
  return { dw, dh, ox, oy }
}

function buildSheet({ posesDir, palette, outDir, avatar, writeAvatar }) {
  const sheetW = COLS * FRAME
  const sheetH = ROWS * FRAME
  const sheet = Buffer.alloc(sheetW * sheetH * 4)

  const placements = {}
  const pending = []
  for (const entry of catalog.poses) {
    if (!existsSync(`${posesDir}/${entry.file}`)) {
      if (!pending.includes(entry.file)) pending.push(entry.file)
      continue
    }
    const fit = entry.fit ?? sheetMeta.defaultFit
    placements[entry.slot] = placeFrame(
      sheet,
      sheetW,
      sheetH,
      entry.slot,
      loadPose(posesDir, entry),
      fit.maxWidth,
      fit.maxHeight,
    )
  }

  mkdirSync(outDir, { recursive: true })
  const mapped = quantizeToPalette(sheetW, sheetH, sheet, palette)
  writeFileSync(`${outDir}/pet-sheet.png`, encodePng(sheetW, sheetH, sheet))

  const preview = Buffer.alloc(FRAME * FRAME * 4)
  for (let y = 0; y < FRAME; y += 1) {
    sheet.copy(preview, y * FRAME * 4, y * sheetW * 4, y * sheetW * 4 + FRAME * 4)
  }
  writeFileSync(`${outDir}/preview.png`, encodePng(FRAME, FRAME, preview))

  const atlas = {
    meta: {
      image: 'pet-sheet.png',
      frameWidth: FRAME,
      frameHeight: FRAME,
      columns: COLS,
      anchor: { x: sheetMeta.anchor.x, y: sheetMeta.anchor.y },
    },
    animations: Object.fromEntries(catalog.actions.map((action) => [action.id, action.animation])),
  }
  writeFileSync(`${outDir}/pet-atlas.json`, `${JSON.stringify(atlas, null, 2)}\n`)

  if (writeAvatar) {
    writeFileSync(`${outDir}/avatar.json`, `${JSON.stringify(avatar, null, 2)}\n`)
  }

  console.log('saved', `${outDir}/pet-sheet.png`, `${sheetW}x${sheetH}`)
  console.log('atlas', `${outDir}/pet-atlas.json`, `${catalog.actions.length} animations`)
  console.log(
    'palette',
    palette.length,
    palette.join(' '),
    'mappedPixels',
    mapped,
    'poses',
    Object.keys(placements).length,
  )
  if (pending.length > 0) {
    console.log(`pending ${pending.length} poses: ${pending.join(' ')}`)
  }
  return { placements, pending }
}

function buildBuiltin() {
  buildSheet({
    posesDir: POSES,
    palette: PALETTE,
    outDir: OUT_DIR,
    avatar: null,
    writeAvatar: false,
  })
}

function buildSkin(id, args) {
  const meta = loadSkinMeta(id)
  const posesDir = skinPosesDir(id)
  const outDir = args.out ?? skinOutDir(id)
  const avatar = {
    schemaVersion: 1,
    id: meta.id,
    name: meta.name,
    version: meta.version,
    renderer: 'atlas',
    size: { width: 128, height: 128 },
    anchor: { x: 0.5, y: 1 },
    preview: 'preview.png',
    resources: { atlas: 'pet-atlas.json', image: 'pet-sheet.png' },
    actions: Object.fromEntries(catalog.actions.map((action) => [action.id, action.id])),
  }
  console.log(`== skin ${meta.id}（${meta.name}）==`)
  const result = buildSheet({
    posesDir,
    palette: meta.palette,
    outDir,
    avatar,
    writeAvatar: true,
  })
  if (result.pending.length > 0) {
    console.log(`WARN 皮肤 ${meta.id} 尚缺 ${result.pending.length} 张姿态，输出为半成品包`)
  }
  return result
}

function parseArgs(argv) {
  const args = { skin: null, allSkins: false, out: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--skin') {
      args.skin = argv[i + 1] ?? null
      i += 1
    } else if (arg === '--all-skins') {
      args.allSkins = true
    } else if (arg === '--out') {
      args.out = argv[i + 1] ?? null
      i += 1
    } else {
      throw new Error(`未知参数：${arg}（可用：--skin <id> / --all-skins / --out <dir>）`)
    }
  }
  return args
}

const isCli =
  process.argv[1] !== undefined &&
  new URL(import.meta.url).pathname
    .replace(/^\/([A-Za-z]:)/, '$1')
    .replace(/\\/g, '/')
    .toLowerCase() === process.argv[1].replace(/\\/g, '/').toLowerCase()

if (isCli) {
  const args = parseArgs(process.argv.slice(2))
  if (args.allSkins) {
    const ids = listSkinIds()
    if (ids.length === 0) throw new Error('assets/pet/skins/ 下没有皮肤')
    for (const id of ids) buildSkin(id, args)
  } else if (args.skin !== null) {
    buildSkin(args.skin, args)
  } else {
    buildBuiltin()
  }
}
