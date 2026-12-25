import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import {
  cutoutWhiteBg,
  decodePng,
  encodePng,
  PALETTE,
  quantizeToPalette,
  resizeArea,
} from './pet-sheet-lib.mjs'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const SRC = `${ROOT}assets/pet/tray-icon-source.png`
const OUT_DIR = `${ROOT}apps/shell/resources`
const SIZES = [16, 24, 32, 48, 64]

function squareCrop(img, padding = 1.06) {
  const { width: w, height: h, data } = img
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  const side = Math.round(Math.max(x1 - x0 + 1, y1 - y0 + 1) * padding)
  const cx = (x0 + x1 + 1) / 2
  const cy = (y0 + y1 + 1) / 2
  const left = Math.round(cx - side / 2)
  const top = Math.round(cy - side / 2)
  const out = Buffer.alloc(side * side * 4)
  for (let y = 0; y < side; y += 1) {
    const sy = top + y
    if (sy < 0 || sy >= h) continue
    for (let x = 0; x < side; x += 1) {
      const sx = left + x
      if (sx < 0 || sx >= w) continue
      data.copy(out, (y * side + x) * 4, (sy * w + sx) * 4, (sy * w + sx) * 4 + 4)
    }
  }
  return { width: side, height: side, data: out }
}

// 小尺寸光学优化：紧裁切、提对比与饱和、加深描边/眼睛，避免位数平均后特征糊掉
function prepareSmall(img, tight = 0.95) {
  const { width: w, height: h, data } = img
  const side = Math.round(Math.min(w, h) * tight)
  const offX = Math.floor((w - side) / 2)
  const offY = Math.floor((h - side) / 2)
  const out = Buffer.alloc(side * side * 4)
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const si = ((offY + y) * w + offX + x) * 4
      const di = (y * side + x) * 4
      let r = data[si]
      let g = data[si + 1]
      let b = data[si + 2]
      const a = data[si + 3]
      if (a > 0) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        r = (r - 128) * 1.1 + 128
        g = (g - 128) * 1.1 + 128
        b = (b - 128) * 1.1 + 128
        const l2 = 0.299 * r + 0.587 * g + 0.114 * b
        r = l2 + (r - l2) * 1.12
        g = l2 + (g - l2) * 1.12
        b = l2 + (b - l2) * 1.12
        if (lum < 120) {
          const k = Math.min(1, ((120 - lum) / 120) * 0.65)
          r = r * (1 - k) + 46 * k
          g = g * (1 - k) + 42 * k
          b = b * (1 - k) + 90 * k
        }
        r = Math.max(0, Math.min(255, r))
        g = Math.max(0, Math.min(255, g))
        b = Math.max(0, Math.min(255, b))
      }
      out[di] = r
      out[di + 1] = g
      out[di + 2] = b
      out[di + 3] = a
    }
  }
  return { width: side, height: side, data: out }
}

function encodeIco(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  const dir = Buffer.alloc(16 * entries.length)
  let offset = header.length + dir.length
  entries.forEach(({ size, data }, index) => {
    const o = index * 16
    dir[o] = size >= 256 ? 0 : size
    dir[o + 1] = size >= 256 ? 0 : size
    dir[o + 2] = 0
    dir[o + 3] = 0
    dir.writeUInt16LE(1, o + 4)
    dir.writeUInt16LE(32, o + 6)
    dir.writeUInt32LE(data.length, o + 8)
    dir.writeUInt32LE(offset, o + 12)
    offset += data.length
  })
  return Buffer.concat([header, dir, ...entries.map((entry) => entry.data)])
}

function toTemplate(img) {
  const data = Buffer.from(img.data)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 0
    data[i + 1] = 0
    data[i + 2] = 0
  }
  return { width: img.width, height: img.height, data }
}

const cropped = squareCrop(cutoutWhiteBg(decodePng(readFileSync(SRC))))
quantizeToPalette(cropped.width, cropped.height, cropped.data, PALETTE)
const base = prepareSmall(cropped)
const entries = SIZES.map((size) => ({
  size,
  data: encodePng(size, size, resizeArea(base, size, size).data),
}))
const templateBase = toTemplate(base)
mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(`${OUT_DIR}/tray-icon.ico`, encodeIco(entries))
writeFileSync(
  `${OUT_DIR}/tray-iconTemplate.png`,
  encodePng(16, 16, resizeArea(templateBase, 16, 16).data),
)
writeFileSync(
  `${OUT_DIR}/tray-iconTemplate@2x.png`,
  encodePng(32, 32, resizeArea(templateBase, 32, 32).data),
)
console.log(
  'saved',
  `${OUT_DIR}/tray-icon.ico`,
  `${OUT_DIR}/tray-iconTemplate.png`,
  `${OUT_DIR}/tray-iconTemplate@2x.png`,
  `sizes=${SIZES.join(',')}`,
  `base=${base.width}`,
)
