import { z } from 'zod'
import { SDK_VERSION } from '@pet/plugin-sdk'
import type { PluginError } from './types'

const REQUIRED_FIELDS = ['id', 'name', 'version', 'icon', 'permissions'] as const
const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

const manifestSchema = z.object({
  id: z.string().regex(ID_PATTERN, 'id 只能使用小写字母、数字和连字符'),
  name: z.string().min(1),
  version: z.string().min(1),
  icon: z.string().min(1),
  permissions: z.array(z.string()),
  protected: z.boolean().optional(),
  renderer: z.string().min(1).optional(),
  avatar: z
    .string()
    .regex(/^[A-Za-z0-9._-]+$/, 'avatar 入口只能是文件名')
    .optional(),
  sdk: z.string().min(1).optional(),
  provides: z.array(z.string().min(1)).optional(),
  consumes: z.array(z.string().min(1)).optional(),
})

export interface PluginManifest {
  id: string
  name: string
  version: string
  icon: string
  permissions: string[]
  protected?: boolean
  renderer?: string
  avatar?: string
  sdk?: string
  provides?: string[]
  consumes?: string[]
}

/** 清单 `sdk` 字段只支持 `^0.2` / `0.2` / `0.2.x` / `0.2.0` 这类主次版本约束。 */
export function isSdkCompatible(range: string): boolean {
  const match = /^\^?(\d+)\.(\d+)(?:\.(?:x|\d+))?$/.exec(range.trim())
  if (match === null) return false
  const current = /^(\d+)\.(\d+)\./.exec(SDK_VERSION)
  if (current === null) return false
  return match[1] === current[1] && match[2] === current[2]
}

export type ManifestResult =
  { ok: true; manifest: PluginManifest } | { ok: false; error: PluginError }

function resolvePluginId(parsed: unknown, fallbackId: string): string {
  if (typeof parsed === 'object' && parsed !== null) {
    const id = (parsed as Record<string, unknown>).id
    if (typeof id === 'string' && ID_PATTERN.test(id)) return id
  }
  return fallbackId
}

export function parseManifest(
  raw: string,
  manifestPath: string,
  fallbackId: string,
): ManifestResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    return {
      ok: false,
      error: {
        pluginId: fallbackId,
        stage: 'manifest',
        message: `plugin.json 不是合法 JSON：${err instanceof Error ? err.message : String(err)}`,
        file: manifestPath,
      },
    }
  }

  const pluginId = resolvePluginId(parsed, fallbackId)
  const result = manifestSchema.safeParse(parsed)
  if (result.success) {
    return { ok: true, manifest: result.data }
  }

  const rawObject =
    typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  const missingFields = REQUIRED_FIELDS.filter(
    (field) => !(field in rawObject) || rawObject[field] === undefined,
  )
  const details = result.error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('；')

  return {
    ok: false,
    error: {
      pluginId,
      stage: 'manifest',
      message: `plugin.json 校验失败：${details}`,
      file: manifestPath,
      ...(missingFields.length > 0 ? { missingFields: [...missingFields] } : {}),
    },
  }
}
