import { existsSync, readFileSync } from 'node:fs'
import { PALETTE, decodePng, parseHex } from './pet-sheet-lib.mjs'
import { listSkinIds, loadSkinMeta, skinOutDir, skinPosesDir } from './pet-skin-lib.mjs'

const DEFAULT_DIR = new URL(
  '../apps/shell/src/renderer/src/assets/avatars/builtin-atlas/',
  import.meta.url,
)
const CATALOG_URL = new URL('../assets/pet/actions.json', import.meta.url)
const POSES_URL = new URL('../assets/pet/poses/', import.meta.url)
const catalog = JSON.parse(readFileSync(CATALOG_URL, 'utf8'))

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

function dirToUrl(dir) {
  if (dir instanceof URL) return dir
  const normalized = String(dir).replace(/\\/g, '/').replace(/\/+$/, '')
  return new URL(`file:///${normalized}/`)
}

export function checkPetAtlas(dir = DEFAULT_DIR, options = {}) {
  const palette = options.palette ?? PALETTE
  const paletteKeys = new Set(palette.map((hex) => parseHex(hex).join(',')))
  const posesDir = options.posesDir ?? POSES_URL
  const posesLabel = options.posesLabel ?? 'assets/pet/poses'
  const partial = options.partial === true
  const issues = []
  const pending = []
  const missingSlots = new Set()
  const base = dirToUrl(dir)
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

  let actionCount = 0
  try {
    if (catalog.schemaVersion !== 1) issues.push('actions.json 的 schemaVersion 必须为 1')
    const types = catalog.types ?? {}
    const sheetMeta = catalog.sheet ?? {}
    if (sheetMeta.columns !== columns) {
      issues.push(
        `actions.json sheet.columns(${sheetMeta.columns}) 与图集 columns(${columns}) 不一致`,
      )
    }
    if (sheetMeta.rows !== rows) {
      issues.push(`actions.json sheet.rows(${sheetMeta.rows}) 与图集行数(${rows}) 不一致`)
    }
    if (sheetMeta.frameWidth !== frameWidth || sheetMeta.frameHeight !== frameHeight) {
      issues.push('actions.json sheet.frameWidth/frameHeight 与图集不一致')
    }
    if (sheetMeta.anchor?.x !== anchor.x || sheetMeta.anchor?.y !== anchor.y) {
      issues.push('actions.json sheet.anchor 与图集不一致')
    }

    const poseSlots = new Set()
    for (const pose of catalog.poses ?? []) {
      if (!Number.isInteger(pose.slot) || pose.slot < 0 || pose.slot >= totalSlots) {
        issues.push(`actions.json 姿态槽位越界：${String(pose.slot)}（共 ${totalSlots} 格）`)
        continue
      }
      if (poseSlots.has(pose.slot)) issues.push(`actions.json 姿态槽位重复：${pose.slot}`)
      poseSlots.add(pose.slot)
      if (typeof pose.file !== 'string' || pose.file === '') {
        issues.push(`actions.json 姿态槽位 ${pose.slot} 缺少文件`)
        continue
      }
      let exists = true
      try {
        readFileSync(new URL(pose.file, posesDir))
      } catch {
        exists = false
      }
      if (!exists) {
        if (partial) {
          if (!pending.includes(pose.file)) pending.push(pose.file)
          missingSlots.add(pose.slot)
        } else {
          issues.push(`姿态文件不存在：${posesLabel}/${pose.file}`)
        }
      }
    }

    const actionIds = new Set()
    const catalogAnimations = {}
    for (const action of catalog.actions ?? []) {
      const id = action.id
      if (typeof id !== 'string' || id === '') {
        issues.push('actions.json 存在缺少 id 的动作')
        continue
      }
      if (actionIds.has(id)) issues.push(`actions.json 动作 id 重复：${id}`)
      actionIds.add(id)
      if (typeof action.name !== 'string' || action.name.trim() === '') {
        issues.push(`动作 ${id} 缺少名称`)
      }
      if (typeof action.type !== 'string' || types[action.type] === undefined) {
        issues.push(`动作 ${id} 的类型「${String(action.type)}」未在 types 中定义`)
      }
      if (typeof action.scene !== 'string' || action.scene.trim() === '') {
        issues.push(`动作 ${id} 缺少适用场景`)
      }
      if (typeof action.description !== 'string' || action.description.trim() === '') {
        issues.push(`动作 ${id} 缺少简要说明`)
      }
      const anim = action.animation
      if (!anim || !Array.isArray(anim.frames) || anim.frames.length === 0) {
        issues.push(`动作 ${id} 缺少动画帧`)
      } else {
        catalogAnimations[id] = anim
      }
    }
    actionCount = actionIds.size

    const atlasNames = new Set(Object.keys(atlas.animations ?? {}))
    for (const id of actionIds) {
      if (!atlasNames.has(id)) issues.push(`动作目录 ${id} 未在 pet-atlas.json 注册`)
    }
    for (const name of atlasNames) {
      if (!actionIds.has(name)) issues.push(`pet-atlas.json 动画 ${name} 未在动作目录登记`)
    }
    for (const [id, anim] of Object.entries(catalogAnimations)) {
      const actual = atlas.animations[id]
      if (actual === undefined) continue
      const normalized = {
        fps: actual.fps,
        loop: actual.loop,
        frames: actual.frames,
        ...(actual.weights !== undefined ? { weights: actual.weights } : {}),
      }
      if (JSON.stringify(normalized) !== JSON.stringify(anim)) {
        issues.push(`动作 ${id} 的动画定义与 pet-atlas.json 不一致`)
      }
    }

    const manifestActions = Object.keys(manifest.actions ?? {})
    for (const id of actionIds) {
      if (!manifestActions.includes(id)) issues.push(`avatar.json actions 缺少 ${id}`)
    }
    for (const key of manifestActions) {
      if (!actionIds.has(key)) issues.push(`avatar.json actions.${key} 未在动作目录登记`)
    }

    for (const slot of used) {
      if (!poseSlots.has(slot)) issues.push(`动画引用了未登记的姿态槽位 ${slot}`)
    }
    for (const slot of poseSlots) {
      if (!used.has(slot)) issues.push(`动作目录姿态槽位 ${slot} 未被任何动画引用`)
    }
  } catch (error) {
    issues.push(
      `动作目录 assets/pet/actions.json 读取失败：${error instanceof Error ? error.message : String(error)}`,
    )
  }

  const allColors = new Set()
  for (const slot of [...used].sort((a, b) => a - b)) {
    if (missingSlots.has(slot)) continue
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

  const foreign = [...allColors].filter((color) => !paletteKeys.has(color))
  if (foreign.length > 0) {
    issues.push(`存在 ${foreign.length} 种色板外颜色：${foreign.slice(0, 5).join(' / ')}`)
  }
  if (allColors.size > palette.length) {
    issues.push(`用色 ${allColors.size} 超过色板上限 ${palette.length}`)
  }

  return {
    ok: issues.length === 0,
    issues,
    partial,
    pending,
    framesUsed: [...used].sort((a, b) => a - b),
    animations: animations.length,
    actions: actionCount,
    colors: allColors.size,
    palette: palette.length,
    sheet: { width: img.width, height: img.height, frameWidth, frameHeight, columns, rows },
    anchor,
  }
}

function skinCheck(id, forcePartial) {
  const meta = loadSkinMeta(id)
  const posesDir = skinPosesDir(id)
  const missing = (catalog.poses ?? []).filter(
    (pose) => !existsSync(`${posesDir}/${pose.file}`),
  ).length
  const dir = skinOutDir(id)
  if (!existsSync(`${dir}/avatar.json`)) {
    throw new Error(`皮肤 ${id} 尚未构建，请先运行 npm run build:skins（缺少 ${dir}/avatar.json）`)
  }
  return checkPetAtlas(dir, {
    palette: meta.palette,
    posesDir: new URL(`file:///${posesDir.replace(/\\/g, '/').replace(/\/+$/, '')}/`),
    posesLabel: `assets/pet/skins/${id}/poses`,
    partial: forcePartial || missing > 0,
  })
}

function parseCliArgs(argv) {
  const args = { skin: null, allSkins: false, partial: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--skin') {
      args.skin = argv[i + 1] ?? null
      i += 1
    } else if (arg === '--all-skins') {
      args.allSkins = true
    } else if (arg === '--partial') {
      args.partial = true
    } else {
      throw new Error(`未知参数：${arg}（可用：--skin <id> / --all-skins / --partial）`)
    }
  }
  return args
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
  const args = parseCliArgs(process.argv.slice(2))
  if (args.allSkins) {
    const ids = listSkinIds()
    if (ids.length === 0) throw new Error('assets/pet/skins/ 下没有皮肤')
    const reports = {}
    let ok = true
    for (const id of ids) {
      const report = skinCheck(id, args.partial)
      reports[id] = report
      if (!report.ok) ok = false
    }
    console.log(JSON.stringify(reports, null, 2))
    process.exitCode = ok ? 0 : 1
  } else if (args.skin !== null) {
    const report = skinCheck(args.skin, args.partial)
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.ok ? 0 : 1
  } else {
    const report = checkPetAtlas()
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.ok ? 0 : 1
  }
}
