import { readFileSync } from 'node:fs'
import { PALETTE, decodePng, parseHex } from './pet-sheet-lib.mjs'

const DEFAULT_DIR = new URL(
  '../apps/shell/src/renderer/src/assets/avatars/builtin-atlas/',
  import.meta.url,
)

const PALETTE_KEYS = new Set(PALETTE.map((hex) => parseHex(hex).join(',')))
const ALPHA_THRESHOLD = 16
const MIN_OPAQUE_PIXELS = 400
const MAX_ANCHOR_DX = 4
const MAX_ANCHOR_GAP_Y = 10

function frameStats(img, slot, frameWidth, frameHeight, columns, rows) {
  const col = slot % columns
  const row = Math.floor(slot / columns)
  if (row >= rows) return null
  let count = 0
  let minX = frameWidth
  let maxX = -1
  let maxY = -1
  const colors = new Set()
  const offX = col * frameWidth
  const offY = row * frameHeight
  for (let y = 0; y < frameHeight; y += 1) {
    for (let x = 0; x < frameWidth; x += 1) {
      const o = ((offY + y) * img.width + offX + x) * 4
      if (img.data[o + 3] <= ALPHA_THRESHOLD) continue
      count += 1
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      colors.add(`${img.data[o]},${img.data[o + 1]},${img.data[o + 2]}`)
    }
  }
  return { count, minX, maxX, maxY, colors }
}

export function checkPetAtlas(dir = DEFAULT_DIR) {
  const issues = []
  const base = dir instanceof URL ? dir : new URL(`file:///${String(dir).replace(/\\/g, '/')}/`)
  const read = (name) => JSON.parse(readFileSync(new URL(name, base), 'utf8'))
  const manifest = read('avatar.json')
  const atlas = read('pet-atlas.json')
  const imageName = atlas.meta?.image
  if (imageName !== manifest.resources?.image) {
    issues.push(`atlas.meta.image(${imageName}) 与 avatar.json resources.image 不一致`)
  }
  if (atlas.meta.image !== 'pet-sheet.png') {
    issues.push(`未知图集图片：${atlas.meta.image}`)
  }
  const img = decodePng(readFileSync(new URL(atlas.meta.image, base)))
  const { frameWidth, frameHeight, columns } = atlas.meta
  if (img.width !== frameWidth * columns) {
    issues.push(`图集宽度 ${img.width} ≠ frameWidth(${frameWidth}) × columns(${columns})`)
  }
  if (img.height % frameHeight !== 0) {
    issues.push(`图集高度 ${img.height} 不是 frameHeight(${frameHeight}) 的整数倍`)
  }
  const rows = Math.floor(img.height / frameHeight)
  const totalSlots = columns * rows
  const anchor = atlas.meta.anchor ?? { x: 0, y: 0 }
  if (anchor.x <= 0 || anchor.x >= frameWidth || anchor.y <= 0 || anchor.y > frameHeight) {
    issues.push(`锚点超出帧范围：(${anchor.x}, ${anchor.y})`)
  }

  const animations = Object.entries(atlas.animations ?? {})
  if (animations.length === 0) issues.push('没有任何动画')
  const used = new Set()
  for (const [name, anim] of animations) {
    if (!Array.isArray(anim.frames) || anim.frames.length === 0) {
      issues.push(`动画 ${name} 没有帧`)
      continue
    }
    if (anim.weights !== undefined && anim.weights.length !== anim.frames.length) {
      issues.push(`动画 ${name} 的 weights 与 frames 数量不一致`)
    }
    for (const slot of anim.frames) {
      if (!Number.isInteger(slot) || slot < 0 || slot >= totalSlots) {
        issues.push(`动画 ${name} 引用越界帧 ${slot}（共 ${totalSlots} 格）`)
        continue
      }
      used.add(slot)
    }
  }

  for (const action of Object.keys(manifest.actions ?? {})) {
    const mapped = manifest.actions[action]
    if (mapped !== undefined && atlas.animations[mapped] === undefined) {
      issues.push(`avatar.json actions.${action} 指向不存在的动画 ${mapped}`)
    }
  }

  const allColors = new Set()
  for (const slot of [...used].sort((a, b) => a - b)) {
    const stats = frameStats(img, slot, frameWidth, frameHeight, columns, rows)
    if (stats === null) continue
    if (stats.count < MIN_OPAQUE_PIXELS) {
      issues.push(`帧 ${slot} 不透明像素过少（${stats.count}），疑似空帧`)
      continue
    }
    for (const color of stats.colors) allColors.add(color)
    const cx = (stats.minX + stats.maxX + 1) / 2
    const dx = Math.abs(cx - anchor.x)
    if (dx > MAX_ANCHOR_DX) {
      issues.push(`帧 ${slot} 水平中心偏离锚点 ${dx.toFixed(1)}px（允许 ${MAX_ANCHOR_DX}px）`)
    }
    const gapY = anchor.y - (stats.maxY + 1)
    if (gapY < 0 || gapY > MAX_ANCHOR_GAP_Y) {
      issues.push(
        `帧 ${slot} 脚底与锚点纵向偏移 ${gapY}px（允许 0~${MAX_ANCHOR_GAP_Y}px，负值表示越过锚点）`,
      )
    }
  }

  const foreign = [...allColors].filter((color) => !PALETTE_KEYS.has(color))
  if (foreign.length > 0) {
    issues.push(`存在 ${foreign.length} 种色板外颜色：${foreign.slice(0, 5).join(' / ')}`)
  }
  if (allColors.size > PALETTE.length) {
    issues.push(`用色 ${allColors.size} 超过色板上限 ${PALETTE.length}`)
  }

  return {
    ok: issues.length === 0,
    issues,
    framesUsed: [...used].sort((a, b) => a - b),
    animations: animations.length,
    colors: allColors.size,
    palette: PALETTE.length,
    sheet: { width: img.width, height: img.height, frameWidth, frameHeight, columns, rows },
    anchor,
  }
}

function realpathSafe(url) {
  return decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:)/, '$1')
}

const isCli =
  process.argv[1] !== undefined &&
  realpathSafe(new URL(import.meta.url))
    .replace(/\\/g, '/')
    .toLowerCase() === process.argv[1].replace(/\\/g, '/').toLowerCase()

if (isCli) {
  const report = checkPetAtlas()
  console.log(JSON.stringify(report, null, 2))
  process.exitCode = report.ok ? 0 : 1
}
