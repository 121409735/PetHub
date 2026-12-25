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
const SRC = `${ROOT}assets/pet/icon-source.png`
const OUT_DIR = `${ROOT}apps/shell/resources`
const SIZES = [16, 24, 32, 48, 64, 128, 256]
const ICNS_ENTRIES = [
  { type: 'icp4', size: 16 },
  { type: 'icp5', size: 32 },
  { type: 'icp6', size: 64 },
  { type: 'ic07', size: 128 },
  { type: 'ic08', size: 256 },
  { type: 'ic09', size: 512 },
  { type: 'ic10', size: 1024 },
  { type: 'ic11', size: 32 },
  { type: 'ic12', size: 64 },
  { type: 'ic13', size: 256 },
  { type: 'ic14', size: 512 },
]

function squareCrop(img, padding = 1.08) {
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

function encodeIcns(entries) {
  const chunks = entries.map(({ type, data }) => {
    const header = Buffer.alloc(8)
    header.write(type, 0, 4, 'ascii')
    header.writeUInt32BE(data.length + 8, 4)
    return Buffer.concat([header, data])
  })
  const header = Buffer.alloc(8)
  header.write('icns', 0, 4, 'ascii')
  header.writeUInt32BE(8 + chunks.reduce((sum, chunk) => sum + chunk.length, 0), 4)
  return Buffer.concat([header, ...chunks])
}

const base = squareCrop(cutoutWhiteBg(decodePng(readFileSync(SRC))))
quantizeToPalette(base.width, base.height, base.data, PALETTE)
const entries = SIZES.map((size) => ({
  size,
  data: encodePng(size, size, resizeArea(base, size, size).data),
}))
const icnsEntries = ICNS_ENTRIES.map(({ type, size }) => ({
  type,
  data: encodePng(size, size, resizeArea(base, size, size).data),
}))
mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(`${OUT_DIR}/icon.ico`, encodeIco(entries))
writeFileSync(`${OUT_DIR}/icon.png`, entries[entries.length - 1].data)
writeFileSync(`${OUT_DIR}/icon.icns`, encodeIcns(icnsEntries))
console.log(
  'saved',
  `${OUT_DIR}/icon.ico`,
  `${OUT_DIR}/icon.icns`,
  `ico=${SIZES.join(',')}`,
  `icns=${ICNS_ENTRIES.map((entry) => entry.size).join(',')}`,
  `base=${base.width}`,
)
