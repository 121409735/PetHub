import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { AVATAR_ID_PATTERN } from '../../shared/avatar'
import { validateUserPack } from './packs'

const MAX_ZIP_BYTES = 100 * 1024 * 1024
const MAX_ENTRY_BYTES = 128 * 1024 * 1024
const MAX_TOTAL_BYTES = 512 * 1024 * 1024
const STAGING_PREFIX = '.import-'

export interface AvatarImportOk {
  ok: true
  id: string
  path: string
}

export interface AvatarImportError {
  ok: false
  error: string
}

export type AvatarImportResult = AvatarImportOk | AvatarImportError

export interface IncomingZipFailure {
  name: string
  renamedTo: string | null
  message: string
}

export interface IncomingZipReport {
  imported: string[]
  failed: IncomingZipFailure[]
}

interface ZipEntry {
  name: string
  flags: number
  method: number
  crc32: number
  compressedSize: number
  uncompressedSize: number
  externalAttrs: number
  localOffset: number
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function removeQuiet(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true })
  } catch {
    // 清理失败不覆盖主流程错误
  }
}

let crcTable: Uint32Array | null = null

function crc32(data: Buffer): number {
  if (crcTable === null) {
    crcTable = new Uint32Array(256)
    for (let i = 0; i < 256; i += 1) {
      let c = i
      for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[i] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i += 1) {
    crc = (crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)) >>> 0
  }
  return (crc ^ 0xffffffff) >>> 0
}

function findEocd(buf: Buffer): number {
  const min = Math.max(0, buf.length - 22 - 0xffff)
  for (let i = buf.length - 22; i >= min; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i
  }
  return -1
}

function readCentralEntries(buf: Buffer, eocdOffset: number): ZipEntry[] {
  const total = buf.readUInt16LE(eocdOffset + 10)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)
  if (total === 0xffff || cdOffset === 0xffffffff) throw new Error('不支持 ZIP64 格式的形象包')
  const entries: ZipEntry[] = []
  let p = cdOffset
  for (let i = 0; i < total; i += 1) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) {
      throw new Error('zip 中央目录损坏')
    }
    const flags = buf.readUInt16LE(p + 8)
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const compressedSize = buf.readUInt32LE(p + 20)
    const uncompressedSize = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const externalAttrs = buf.readUInt32LE(p + 38)
    const localOffset = buf.readUInt32LE(p + 42)
    const endName = p + 46 + nameLen
    if (endName > buf.length) throw new Error('zip 中央目录损坏')
    entries.push({
      name: buf.subarray(p + 46, endName).toString('utf8'),
      flags,
      method,
      crc32: crc,
      compressedSize,
      uncompressedSize,
      externalAttrs,
      localOffset,
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

function extractZipSafely(zipPath: string, destDir: string): void {
  let stat
  try {
    stat = statSync(zipPath)
  } catch {
    throw new Error(`找不到 zip 文件：${zipPath}`)
  }
  if (!stat.isFile()) throw new Error(`不是文件：${zipPath}`)
  if (stat.size > MAX_ZIP_BYTES) throw new Error('zip 文件过大')
  const buf = readFileSync(zipPath)
  const eocd = findEocd(buf)
  if (eocd < 0) throw new Error('不是有效的 zip 文件')
  const entries = readCentralEntries(buf, eocd)
  const destRoot = resolve(destDir)
  mkdirSync(destRoot, { recursive: true })
  let totalBytes = 0

  for (const entry of entries) {
    const normalized = entry.name.replace(/\\/g, '/')
    const isDir = normalized.endsWith('/')
    const name = normalized.replace(/\/+$/, '')
    if (name === '') continue
    const segments = name.split('/')
    if (segments.includes('__MACOSX') || segments[segments.length - 1] === '.DS_Store') continue
    if (
      name.startsWith('/') ||
      /^[A-Za-z]:/.test(name) ||
      segments.some((segment) => segment === '' || segment === '.' || segment === '..')
    ) {
      throw new Error(`zip 包含越界路径：${entry.name}`)
    }
    const target = resolve(destRoot, name)
    const rel = relative(destRoot, target)
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
      throw new Error(`zip 包含越界路径：${entry.name}`)
    }
    if ((entry.flags & 1) !== 0) throw new Error(`zip 条目已加密：${entry.name}`)
    const unixMode = (entry.externalAttrs >>> 16) & 0o170000
    if (unixMode === 0o120000) throw new Error(`zip 包含符号链接：${entry.name}`)
    if (isDir) {
      mkdirSync(target, { recursive: true })
      continue
    }
    if (entry.method !== 0 && entry.method !== 8) {
      throw new Error(`不支持的 zip 压缩方式（${entry.method}）：${entry.name}`)
    }
    if (entry.uncompressedSize > MAX_ENTRY_BYTES) {
      throw new Error(`zip 条目过大：${entry.name}`)
    }
    totalBytes += entry.uncompressedSize
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('zip 解压后总大小过大')

    const lo = entry.localOffset
    if (lo + 30 > buf.length || buf.readUInt32LE(lo) !== 0x04034b50) {
      throw new Error(`zip 本地文件头损坏：${entry.name}`)
    }
    const localNameLen = buf.readUInt16LE(lo + 26)
    const localExtraLen = buf.readUInt16LE(lo + 28)
    const start = lo + 30 + localNameLen + localExtraLen
    const end = start + entry.compressedSize
    if (end > buf.length) throw new Error(`zip 数据截断：${entry.name}`)
    const compressed = buf.subarray(start, end)
    let data: Buffer
    if (entry.uncompressedSize === 0) {
      data = Buffer.alloc(0)
    } else if (entry.method === 0) {
      data = Buffer.from(compressed)
    } else {
      try {
        data = inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES })
      } catch (err) {
        throw new Error(`zip 条目解压失败（${entry.name}）：${errorMessage(err)}`, { cause: err })
      }
    }
    if (data.length !== entry.uncompressedSize) {
      throw new Error(`zip 条目大小与声明不符：${entry.name}`)
    }
    if (crc32(data) !== entry.crc32) throw new Error(`zip 条目校验失败（CRC 不匹配）：${entry.name}`)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, data)
  }
}

function ensureAvatarsDir(avatarsDir: string): string {
  const root = resolve(avatarsDir)
  mkdirSync(root, { recursive: true })
  return root
}

function makeStaging(avatarsRoot: string): string {
  return mkdtempSync(join(avatarsRoot, STAGING_PREFIX))
}

function placePack(
  rootDir: string,
  id: string,
  avatarsRoot: string,
  overwrite: boolean,
): AvatarImportResult {
  const target = join(avatarsRoot, id)
  if (!existsSync(target)) {
    try {
      renameSync(rootDir, target)
    } catch (err) {
      return { ok: false, error: `写入形象目录失败：${errorMessage(err)}` }
    }
    return { ok: true, id, path: target }
  }
  if (!overwrite) return { ok: false, error: `同名形象「${id}」已存在，请先移除旧形象再导入` }
  const backup = join(avatarsRoot, `.backup-${id}-${Date.now()}`)
  try {
    renameSync(target, backup)
    renameSync(rootDir, target)
  } catch (err) {
    try {
      if (!existsSync(target) && existsSync(backup)) renameSync(backup, target)
    } catch {
      // 回滚失败的极端情况保留 backup 供人工恢复
    }
    return { ok: false, error: `替换旧形象失败：${errorMessage(err)}` }
  }
  removeQuiet(backup)
  return { ok: true, id, path: target }
}

function readManifestId(dir: string): string {
  let raw: string
  try {
    raw = readFileSync(join(dir, 'avatar.json'), 'utf8')
  } catch {
    throw new Error('缺少 avatar.json')
  }
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (err) {
    throw new Error(`avatar.json 不是合法 JSON：${errorMessage(err)}`, { cause: err })
  }
  const id =
    typeof json === 'object' && json !== null && !Array.isArray(json)
      ? (json as { id?: unknown }).id
      : undefined
  if (typeof id !== 'string' || !AVATAR_ID_PATTERN.test(id)) {
    throw new Error('avatar.json 的 id 缺失或不合法')
  }
  return id
}

export function importAvatarPackFromDir(
  sourceDir: string,
  avatarsDir: string,
  options: { overwrite?: boolean } = {},
): AvatarImportResult {
  const source = resolve(sourceDir)
  let stat
  try {
    stat = statSync(source)
  } catch {
    return { ok: false, error: `找不到形象包目录：${sourceDir}` }
  }
  if (!stat.isDirectory()) return { ok: false, error: `不是目录：${sourceDir}` }
  const id = basename(source)
  if (!AVATAR_ID_PATTERN.test(id)) {
    return { ok: false, error: `目录名「${id}」不是合法形象 id（小写字母、数字与连字符，且以字母或数字开头）` }
  }
  const validation = validateUserPack(source, id)
  if (validation.manifest === null) {
    return { ok: false, error: validation.error?.message ?? '形象清单无效' }
  }
  const avatarsRoot = ensureAvatarsDir(avatarsDir)
  const target = join(avatarsRoot, id)
  if (source === target) return { ok: true, id, path: target }
  const staging = makeStaging(avatarsRoot)
  try {
    cpSync(source, staging, { recursive: true })
  } catch (err) {
    removeQuiet(staging)
    return { ok: false, error: `复制形象包失败：${errorMessage(err)}` }
  }
  const result = placePack(staging, id, avatarsRoot, options.overwrite === true)
  if (!result.ok) removeQuiet(staging)
  return result
}

export function importAvatarPackFromZip(
  zipPath: string,
  avatarsDir: string,
  options: { overwrite?: boolean } = {},
): AvatarImportResult {
  const avatarsRoot = ensureAvatarsDir(avatarsDir)
  const staging = makeStaging(avatarsRoot)
  try {
    const extractDir = join(staging, 'extract')
    extractZipSafely(zipPath, extractDir)
    const entries = readdirSync(extractDir, { withFileTypes: true }).filter(
      (entry) => entry.name !== '__MACOSX' && entry.name !== '.DS_Store',
    )
    let root: string
    let id: string
    if (entries.some((entry) => entry.isFile() && entry.name === 'avatar.json')) {
      root = extractDir
      id = readManifestId(root)
    } else {
      const dirs = entries.filter((entry) => entry.isDirectory())
      if (entries.length !== 1 || dirs.length !== 1) {
        throw new Error('zip 根目录需包含 avatar.json 或单个形象包文件夹')
      }
      root = join(extractDir, dirs[0].name)
      id = dirs[0].name
      if (!AVATAR_ID_PATTERN.test(id)) {
        throw new Error(`目录名「${id}」不是合法形象 id（小写字母、数字与连字符，且以字母或数字开头）`)
      }
    }
    const validation = validateUserPack(root, id)
    if (validation.manifest === null) throw new Error(validation.error?.message ?? '形象清单无效')
    const result = placePack(root, id, avatarsRoot, options.overwrite === true)
    if (!result.ok) throw new Error(result.error)
    return result
  } catch (err) {
    return { ok: false, error: errorMessage(err) }
  } finally {
    removeQuiet(staging)
  }
}

export function importIncomingZips(avatarsDir: string): IncomingZipReport {
  const report: IncomingZipReport = { imported: [], failed: [] }
  let names: string[]
  try {
    names = readdirSync(avatarsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && /\.zip$/i.test(entry.name))
      .map((entry) => entry.name)
      .sort()
  } catch {
    return report
  }
  for (const name of names) {
    const zipPath = join(avatarsDir, name)
    const result = importAvatarPackFromZip(zipPath, avatarsDir, { overwrite: false })
    if (result.ok) {
      try {
        unlinkSync(zipPath)
      } catch {
        // 已导入成功，zip 删除失败不影响结果
      }
      report.imported.push(result.id)
      continue
    }
    let renamedTo: string | null = null
    const failedName = `${name}.failed`
    try {
      const dest = join(avatarsDir, failedName)
      if (existsSync(dest)) unlinkSync(dest)
      renameSync(zipPath, dest)
      renamedTo = failedName
    } catch {
      // 改名失败时保留原 zip 并照常报错
    }
    report.failed.push({ name, renamedTo, message: result.error })
  }
  return report
}