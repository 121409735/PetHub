import { readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, inflateSync } from 'node:zlib'

const ROOT = 'D:/Workspace/AiWorkSpace/PetHub'
const POSES = `${ROOT}/assets/pet/poses`
const OUT = `${ROOT}/apps/shell/src/renderer/src/assets/pet/pet-sheet.png`

const FRAME = 256
const COLS = 4
const CENTER_X = 128
const FOOT_Y = 250
const MAX_H = 238
const MAX_W = 244
const PEEK_MAX_W = 214
const PEEK_MAX_H = 170

function decodePng(buf) {
  let pos = 8
  let width = 0
  let height = 0
  let colorType = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      const bitDepth = data[8]
      colorType = data[9]
      const interlace = data[12]
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
        throw new Error(
          `不支持的 PNG 格式 depth=${bitDepth} color=${colorType} interlace=${interlace}`,
        )
      }
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const bpp = colorType === 6 ? 4 : 3
  const stride = width * bpp
  const out = Buffer.alloc(width * height * 4)
  let prev = Buffer.alloc(stride)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)))
    for (let i = 0; i < stride; i += 1) {
      const a = i >= bpp ? line[i - bpp] : 0
      const b = prev[i]
      const c = i >= bpp ? prev[i - bpp] : 0
      let v = line[i]
      if (filter === 1) v = (v + a) & 255
      else if (filter === 2) v = (v + b) & 255
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255
      }
      line[i] = v
    }
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4
      out[o] = line[x * bpp]
      out[o + 1] = line[x * bpp + 1]
      out[o + 2] = line[x * bpp + 2]
      out[o + 3] = bpp === 4 ? line[x * bpp + 3] : 255
    }
    prev = line
  }
  return { width, height, data: out }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// 白底抠图：边界洪泛 + 边缘 1px 半透明，保留插画平涂色块内部的白色高光
function cutoutWhiteBg(img) {
  const { width: w, height: h, data } = img
  const isWhite = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4
    const r = data[o]
    const g = data[o + 1]
    const b = data[o + 2]
    const mx = Math.max(r, g, b)
    const mn = Math.min(r, g, b)
    isWhite[i] = data[o + 3] > 0 && mn > 235 && mx - mn < 14 ? 1 : 0
  }
  const bg = new Uint8Array(w * h)
  const stack = []
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = y * w + x
    if (isWhite[i] === 1 && bg[i] === 0) {
      bg[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < w; x += 1) {
    push(x, 0)
    push(x, h - 1)
  }
  for (let y = 0; y < h; y += 1) {
    push(0, y)
    push(w - 1, y)
  }
  while (stack.length > 0) {
    const i = stack.pop()
    const x = i % w
    const y = (i - x) / w
    push(x + 1, y)
    push(x - 1, y)
    push(x, y + 1)
    push(x, y - 1)
  }
  const out = Buffer.from(data)
  const touchesBg = (x, y) =>
    (x > 0 && bg[y * w + x - 1] === 1) ||
    (x < w - 1 && bg[y * w + x + 1] === 1) ||
    (y > 0 && bg[(y - 1) * w + x] === 1) ||
    (y < h - 1 && bg[(y + 1) * w + x] === 1)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x
      const o = i * 4
      if (bg[i] === 1) out[o + 3] = 0
      else if (touchesBg(x, y)) {
        if (isWhite[i] === 1) out[o + 3] = 0
        else {
          out[o + 3] = 255
          out[o] = Math.min(255, out[o] + 24)
          out[o + 1] = Math.min(255, out[o + 1] + 24)
          out[o + 2] = Math.min(255, out[o + 2] + 24)
        }
      } else out[o + 3] = 255
    }
  }
  return { width: w, height: h, data: out }
}

function trim(img) {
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
  const tw = x1 - x0 + 1
  const th = y1 - y0 + 1
  const out = Buffer.alloc(tw * th * 4)
  for (let y = 0; y < th; y += 1) {
    data.copy(out, y * tw * 4, ((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + tw) * 4)
  }
  return { width: tw, height: th, data: out }
}

function flipH(img) {
  const { width: w, height: h, data } = img
  const out = Buffer.alloc(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      data.copy(out, (y * w + (w - 1 - x)) * 4, (y * w + x) * 4, (y * w + x) * 4 + 4)
    }
  }
  return { width: w, height: h, data: out }
}

// 面积平均缩小（预乘 alpha 避免白边）
function resizeArea(img, dw, dh) {
  const { width: sw, height: sh, data } = img
  const out = Buffer.alloc(dw * dh * 4)
  const scaleX = sw / dw
  const scaleY = sh / dh
  for (let dy = 0; dy < dh; dy += 1) {
    const sy0 = dy * scaleY
    const sy1 = (dy + 1) * scaleY
    const iy0 = Math.floor(sy0)
    const iy1 = Math.min(sh - 1, Math.ceil(sy1) - 1)
    for (let dx = 0; dx < dw; dx += 1) {
      const sx0 = dx * scaleX
      const sx1 = (dx + 1) * scaleX
      const ix0 = Math.floor(sx0)
      const ix1 = Math.min(sw - 1, Math.ceil(sx1) - 1)
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let wsum = 0
      for (let sy = iy0; sy <= iy1; sy += 1) {
        const wy = Math.min(sy1, sy + 1) - Math.max(sy0, sy)
        if (wy <= 0) continue
        for (let sx = ix0; sx <= ix1; sx += 1) {
          const wx = Math.min(sx1, sx + 1) - Math.max(sx0, sx)
          if (wx <= 0) continue
          const weight = wx * wy
          const o = (sy * sw + sx) * 4
          const alpha = data[o + 3] / 255
          r += data[o] * alpha * weight
          g += data[o + 1] * alpha * weight
          b += data[o + 2] * alpha * weight
          a += data[o + 3] * weight
          wsum += weight
        }
      }
      const o = (dy * dw + dx) * 4
      if (wsum > 0 && a > 0) {
        const alphaSum = a / wsum
        const aNorm = a / 255
        out[o] = Math.min(255, Math.round(r / aNorm))
        out[o + 1] = Math.min(255, Math.round(g / aNorm))
        out[o + 2] = Math.min(255, Math.round(b / aNorm))
        out[o + 3] = Math.min(255, Math.round(alphaSum))
      }
    }
  }
  return { width: dw, height: dh, data: out }
}

function blit(sheet, sheetW, sheetH, img, ox, oy) {
  for (let y = 0; y < img.height; y += 1) {
    const ty = oy + y
    if (ty < 0 || ty >= sheetH) continue
    for (let x = 0; x < img.width; x += 1) {
      const tx = ox + x
      if (tx < 0 || tx >= sheetW) continue
      const s = (y * img.width + x) * 4
      const d = (ty * sheetW + tx) * 4
      const sa = img.data[s + 3] / 255
      if (sa <= 0) continue
      const da = sheet[d + 3] / 255
      const outA = sa + da * (1 - sa)
      if (outA <= 0) continue
      for (let k = 0; k < 3; k += 1) {
        sheet[d + k] = Math.round((img.data[s + k] * sa + sheet[d + k] * da * (1 - sa)) / outA)
      }
      sheet[d + 3] = Math.round(outA * 255)
    }
  }
}

function loadPose(name, options = {}) {
  const img = cutoutWhiteBg(decodePng(readFileSync(`${POSES}/${name}.png`)))
  return trim(img)
}

function placeFrame(sheet, sheetW, sheetH, slot, img, maxW, maxH, allowUp = false) {
  const scale = Math.min(maxW / img.width, maxH / img.height, allowUp ? 99 : 1)
  const dw = Math.max(1, Math.round(img.width * scale))
  const dh = Math.max(1, Math.round(img.height * scale))
  const resized = resizeArea(img, dw, dh)
  const col = slot % COLS
  const row = Math.floor(slot / COLS)
  const ox = col * FRAME + Math.round(CENTER_X - dw / 2)
  const oy = row * FRAME + Math.round(FOOT_Y - dh)
  blit(sheet, sheetW, sheetH, resized, ox, oy)
  return { dw, dh }
}

const sheetW = COLS * FRAME
const sheetH = 4 * FRAME
const sheet = Buffer.alloc(sheetW * sheetH * 4)

const neutral = loadPose('neutral')
const lookSide = loadPose('look-side')
const poses = {
  0: neutral,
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
const meta = {}
for (const [slot, img] of Object.entries(poses)) {
  const s = Number(slot)
  if (s === 15) {
    meta[s] = placeFrame(sheet, sheetW, sheetH, s, img, PEEK_MAX_W, PEEK_MAX_H)
  } else {
    meta[s] = placeFrame(sheet, sheetW, sheetH, s, img, MAX_W, MAX_H)
  }
}
writeFileSync(OUT, encodePng(sheetW, sheetH, sheet))
console.log('saved', OUT, `${sheetW}x${sheetH}`, 'neutral trimmed', neutral.width, neutral.height)
console.log('placements', meta)
