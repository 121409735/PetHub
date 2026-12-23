export const API_ORIGIN = 'https://api.mymemory.translated.net'
/** MyMemory 单次请求上限 500 字符，留一点余量 */
export const MAX_QUERY_CHARS = 450

export interface LanguageOption {
  code: string
  label: string
}

export const LANGUAGES: readonly LanguageOption[] = [
  { code: 'zh-CN', label: '中文' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'es', label: 'Español' },
  { code: 'ru', label: 'Русский' },
]

export type LanguageCode = 'zh-CN' | 'en' | 'ja' | 'ko' | 'fr' | 'de' | 'es' | 'ru'

export const DEFAULT_TARGET: LanguageCode = 'zh-CN'

const KANA_PATTERN = /[\u3040-\u30ff\u31f0-\u31ff]/
const HANGUL_PATTERN = /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/
const CJK_PATTERN = /[\u3400-\u4dbf\u4e00-\u9fff]/
const CYRILLIC_PATTERN = /[\u0400-\u04ff]/

export function detectLanguage(text: string): LanguageCode {
  if (KANA_PATTERN.test(text)) return 'ja'
  if (HANGUL_PATTERN.test(text)) return 'ko'
  if (CJK_PATTERN.test(text)) return 'zh-CN'
  if (CYRILLIC_PATTERN.test(text)) return 'ru'
  return 'en'
}

export function isCjkLanguage(code: string): boolean {
  return code === 'zh-CN' || code === 'ja' || code === 'ko'
}

export function languageLabel(code: string): string {
  return LANGUAGES.find((item) => item.code === code)?.label ?? code
}

export function buildTranslateUrl(text: string, source: string, target: string): string {
  const query = new URLSearchParams({ q: text, langpair: `${source}|${target}` })
  return `${API_ORIGIN}/get?${query.toString()}`
}

export function splitSentences(paragraph: string): string[] {
  return paragraph
    .split(/(?<=[。！？!?；;])|(?<=\.)(?=\s)/)
    .map((part) => part.trim())
    .filter((part) => part !== '')
}

function hardSplit(text: string, limit: number, cjk: boolean): string[] {
  const pieces: string[] = []
  let rest = text.trim()
  while (rest.length > limit) {
    const window = rest.slice(0, limit)
    let cut = limit
    if (!cjk) {
      const space = window.lastIndexOf(' ')
      if (space > 0) cut = space
    }
    const piece = rest.slice(0, cut).trim()
    if (piece !== '') pieces.push(piece)
    rest = rest.slice(cut).trim()
  }
  if (rest !== '') pieces.push(rest)
  return pieces
}

export function chunkParagraph(
  paragraph: string,
  source: string,
  limit = MAX_QUERY_CHARS,
): string[] {
  const cjk = isCjkLanguage(source)
  const separator = cjk ? '' : ' '
  const pieces = splitSentences(paragraph).flatMap((sentence) => hardSplit(sentence, limit, cjk))
  const chunks: string[] = []
  let current = ''
  for (const piece of pieces) {
    const candidate = current === '' ? piece : `${current}${separator}${piece}`
    if (candidate.length <= limit) {
      current = candidate
    } else {
      if (current !== '') chunks.push(current)
      current = piece
    }
  }
  if (current !== '') chunks.push(current)
  return chunks
}

export type ParseResult = { ok: true; text: string } | { ok: false; error: string }

export function parseTranslateBody(body: string): ParseResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return { ok: false, error: '翻译接口返回了无法解析的内容' }
  }
  if (parsed === null || typeof parsed !== 'object') {
    return { ok: false, error: '翻译接口返回了无法解析的内容' }
  }
  const record = parsed as {
    responseData?: { translatedText?: unknown }
    responseStatus?: unknown
    responseDetails?: unknown
    quotaFinished?: unknown
  }
  const text =
    typeof record.responseData?.translatedText === 'string'
      ? record.responseData.translatedText
      : ''
  const status = Number(record.responseStatus)
  if (status === 200 && text !== '') return { ok: true, text }
  if (record.quotaFinished === true) {
    return { ok: false, error: 'MyMemory 今日免费额度已用完，明天再试' }
  }
  const detail =
    typeof record.responseDetails === 'string' && record.responseDetails.trim() !== ''
      ? record.responseDetails.trim()
      : text.trim()
  return { ok: false, error: detail === '' ? '翻译接口返回了未知错误' : `翻译失败：${detail}` }
}

export type Fetcher = (url: string) => Promise<string>

export type TranslateResult =
  { ok: true; text: string; source: LanguageCode } | { ok: false; error: string }

export async function translateText(
  text: string,
  target: string,
  fetchBody: Fetcher,
  limit = MAX_QUERY_CHARS,
): Promise<TranslateResult> {
  if (text.trim() === '') return { ok: false, error: '先把要翻译的内容粘贴进来' }
  const source = detectLanguage(text)
  if (source === target) {
    return { ok: false, error: `检测到原文是${languageLabel(source)}，换个目标语言试试` }
  }
  const joiner = isCjkLanguage(target) ? '' : ' '
  const lines = text.split(/\r?\n/)
  const translatedLines: string[] = []
  for (const line of lines) {
    if (line.trim() === '') {
      translatedLines.push('')
      continue
    }
    const chunks = chunkParagraph(line, source, limit)
    const translatedChunks: string[] = []
    for (const chunk of chunks) {
      let body: string
      try {
        body = await fetchBody(buildTranslateUrl(chunk, source, target))
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
      const parsed = parseTranslateBody(body)
      if (!parsed.ok) return parsed
      translatedChunks.push(parsed.text)
    }
    translatedLines.push(translatedChunks.join(joiner))
  }
  return { ok: true, text: translatedLines.join('\n'), source }
}
