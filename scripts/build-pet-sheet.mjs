import { readFileSync, writeFileSync } from 'node:fs'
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

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const POSES = `${ROOT}assets/pet/poses`
const OUT_DIR = `${ROOT}apps/shell/src/renderer/src/assets/avatars/builtin-atlas`
const catalog = JSON.parse(readFileSync(`${ROOT}assets/pet/actions.json`, 'utf8'))

const sheetMeta = catalog.sheet
const FRAME = sheetMeta.frameWidth
const COLS = sheetMeta.columns
const ROWS = sheetMeta.rows
const CENTER_X = sheetMeta.centerX
const FOOT_Y = sheetMeta.footY

function loadPose(entry) {
  const raw = decodePng(readFileSync(`${POSES}/${entry.file}`))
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

const sheetW = COLS * FRAME
const sheetH = ROWS * FRAME
const sheet = Buffer.alloc(sheetW * sheetH * 4)

const placements = {}
for (const entry of catalog.poses) {
  const fit = entry.fit ?? sheetMeta.defaultFit
  placements[entry.slot] = placeFrame(
    sheet,
    sheetW,
    sheetH,
    entry.slot,
    loadPose(entry),
    fit.maxWidth,
    fit.maxHeight,
  )
}

const mapped = quantizeToPalette(sheetW, sheetH, sheet, PALETTE)
writeFileSync(`${OUT_DIR}/pet-sheet.png`, encodePng(sheetW, sheetH, sheet))

const preview = Buffer.alloc(FRAME * FRAME * 4)
sheet.copy(preview, 0, 0, FRAME * FRAME * 4)
writeFileSync(`${OUT_DIR}/preview.png`, encodePng(FRAME, FRAME, preview))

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
writeFileSync(`${OUT_DIR}/pet-atlas.json`, `${JSON.stringify(atlas, null, 2)}\n`)

console.log('saved', `${OUT_DIR}/pet-sheet.png`, `${sheetW}x${sheetH}`)
console.log('atlas', `${OUT_DIR}/pet-atlas.json`, `${catalog.actions.length} animations`)
console.log('palette', PALETTE.length, PALETTE.join(' '), 'mappedPixels', mapped)
console.log('placements', JSON.stringify(placements))
