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

const FRAME = 256
const COLS = 4
const ROWS = 4
const CENTER_X = 128
const FOOT_Y = 250
const MAX_H = 238
const MAX_W = 244
const PEEK_MAX_W = 214
const PEEK_MAX_H = 170

function loadPose(name, transform = (img) => img) {
  const raw = decodePng(readFileSync(`${POSES}/${name}.png`))
  return trim(transform(cutoutWhiteBg(raw)))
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

const neutral = loadPose('neutral')
const lookSide = loadPose('look-side')
const poses = {
  0: neutral,
  1: loadPose('walk-a'),
  2: loadPose('walk-b'),
  4: loadPose('sleepy-nod'),
  8: loadPose('stretch-peak'),
  9: lookSide,
  10: flipH(lookSide),
  11: loadPose('pet-happy'),
  12: loadPose('annoyed'),
  13: loadPose('drag-dangle'),
  14: loadPose('work-typing'),
  15: loadPose('lie-peek'),
}

const placements = {}
for (const [slot, img] of Object.entries(poses)) {
  const s = Number(slot)
  placements[s] =
    s === 15
      ? placeFrame(sheet, sheetW, sheetH, s, img, PEEK_MAX_W, PEEK_MAX_H)
      : placeFrame(sheet, sheetW, sheetH, s, img, MAX_W, MAX_H)
}

const mapped = quantizeToPalette(sheetW, sheetH, sheet, PALETTE)
writeFileSync(`${OUT_DIR}/pet-sheet.png`, encodePng(sheetW, sheetH, sheet))

const preview = Buffer.alloc(FRAME * FRAME * 4)
sheet.copy(preview, 0, 0, FRAME * FRAME * 4)
writeFileSync(`${OUT_DIR}/preview.png`, encodePng(FRAME, FRAME, preview))

console.log('saved', `${OUT_DIR}/pet-sheet.png`, `${sheetW}x${sheetH}`)
console.log('palette', PALETTE.length, PALETTE.join(' '), 'mappedPixels', mapped)
console.log('placements', JSON.stringify(placements))
