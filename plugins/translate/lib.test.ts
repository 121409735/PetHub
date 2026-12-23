import { describe, expect, it } from 'vitest'
import {
  buildTranslateUrl,
  chunkParagraph,
  detectLanguage,
  isCjkLanguage,
  languageLabel,
  MAX_QUERY_CHARS,
  parseTranslateBody,
  splitSentences,
  translateText,
} from './lib'

const okBody = (text: string): string =>
  JSON.stringify({ responseData: { translatedText: text }, responseStatus: 200 })

function echoFetcher(calls: string[] = []): (url: string) => Promise<string> {
  return async (url) => {
    calls.push(url)
    const q = new URL(url).searchParams.get('q') ?? ''
    return okBody(`[${q}]`)
  }
}

describe('translate 语言识别', () => {
  it('按文字系统识别常见语言', () => {
    expect(detectLanguage('你好世界')).toBe('zh-CN')
    expect(detectLanguage('こんにちは世界')).toBe('ja')
    expect(detectLanguage('안녕하세요')).toBe('ko')
    expect(detectLanguage('Привет мир')).toBe('ru')
    expect(detectLanguage('hello world')).toBe('en')
  })

  it('CJK 判断与标签', () => {
    expect(isCjkLanguage('zh-CN')).toBe(true)
    expect(isCjkLanguage('ja')).toBe(true)
    expect(isCjkLanguage('en')).toBe(false)
    expect(languageLabel('en')).toBe('English')
    expect(languageLabel('unknown')).toBe('unknown')
  })
})

describe('translate 分句与分块', () => {
  it('中英文按句号感叹号分句，句内小数点不拆', () => {
    expect(splitSentences('你好。今天天气不错！')).toEqual(['你好。', '今天天气不错！'])
    expect(splitSentences('Hello. How are you?')).toEqual(['Hello.', 'How are you?'])
    expect(splitSentences('Pi is 3.14 today.')).toEqual(['Pi is 3.14 today.'])
  })

  it('长段落按句边界装进不超过上限的分块', () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i}.`).join(' ')
    const chunks = chunkParagraph(text, 'en')
    expect(chunks.length).toBeGreaterThan(1)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_QUERY_CHARS)
    }
    expect(chunks.join(' ')).toBe(text)
  })

  it('没有标点的超长文本会被硬切到上限内', () => {
    const chunks = chunkParagraph('a'.repeat(1000), 'en')
    expect(chunks.length).toBeGreaterThanOrEqual(3)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(MAX_QUERY_CHARS)
    }
    expect(chunks.join('')).toBe('a'.repeat(1000))
  })
})

describe('translate 请求与响应解析', () => {
  it('URL 正确编码文本与语言对', () => {
    const url = buildTranslateUrl('hello world', 'en', 'zh-CN')
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://api.mymemory.translated.net/get')
    expect(parsed.searchParams.get('q')).toBe('hello world')
    expect(parsed.searchParams.get('langpair')).toBe('en|zh-CN')
  })

  it('解析成功、接口错误、额度用完与非法 JSON', () => {
    expect(parseTranslateBody(okBody('你好'))).toEqual({ ok: true, text: '你好' })
    expect(
      parseTranslateBody(
        JSON.stringify({
          responseStatus: '403',
          responseDetails: 'QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS',
          responseData: { translatedText: 'QUERY LENGTH LIMIT EXCEEDED' },
        }),
      ),
    ).toEqual({
      ok: false,
      error: '翻译失败：QUERY LENGTH LIMIT EXCEEDED. MAX ALLOWED QUERY : 500 CHARS',
    })
    expect(
      parseTranslateBody(JSON.stringify({ responseStatus: 200, quotaFinished: true })),
    ).toEqual({ ok: false, error: 'MyMemory 今日免费额度已用完，明天再试' })
    expect(parseTranslateBody('not json')).toEqual({
      ok: false,
      error: '翻译接口返回了无法解析的内容',
    })
  })
})

describe('translate 整体流程', () => {
  it('空内容与原文已是目标语言时直接提示', async () => {
    const calls: string[] = []
    expect(await translateText('   ', 'zh-CN', echoFetcher(calls))).toEqual({
      ok: false,
      error: '先把要翻译的内容粘贴进来',
    })
    expect(await translateText('hello', 'en', echoFetcher(calls))).toEqual({
      ok: false,
      error: '检测到原文是English，换个目标语言试试',
    })
    expect(calls).toEqual([])
  })

  it('段落保留换行，空行不请求，中文源带正确语言对', async () => {
    const calls: string[] = []
    const result = await translateText('你好。\n\n世界。', 'en', echoFetcher(calls))
    expect(result).toEqual({ ok: true, text: '[你好。]\n\n[世界。]', source: 'zh-CN' })
    expect(calls).toHaveLength(2)
    for (const url of calls) {
      expect(new URL(url).searchParams.get('langpair')).toBe('zh-CN|en')
    }
  })

  it('长文本分块请求，非 CJK 目标用空格拼接', async () => {
    const calls: string[] = []
    const result = await translateText('第一句。第二句。', 'en', echoFetcher(calls), 4)
    expect(result).toEqual({ ok: true, text: '[第一句。] [第二句。]', source: 'zh-CN' })
    expect(calls).toHaveLength(2)
  })

  it('目标为中文时译文分块直接拼接', async () => {
    const calls: string[] = []
    const result = await translateText('Hello. World.', 'zh-CN', echoFetcher(calls), 7)
    expect(result).toEqual({ ok: true, text: '[Hello.][World.]', source: 'en' })
    expect(calls).toHaveLength(2)
  })

  it('网络异常与接口错误都返回可读错误', async () => {
    const failing = async (): Promise<string> => {
      throw new Error('请求超时')
    }
    expect(await translateText('hello', 'zh-CN', failing)).toEqual({
      ok: false,
      error: '请求超时',
    })
    const apiError = async (): Promise<string> =>
      JSON.stringify({
        responseStatus: '403',
        responseDetails: 'PLEASE SELECT TWO DISTINCT LANGUAGES',
        responseData: { translatedText: 'PLEASE SELECT TWO DISTINCT LANGUAGES' },
      })
    expect(await translateText('こんにちは。', 'zh-CN', apiError)).toEqual({
      ok: false,
      error: '翻译失败：PLEASE SELECT TWO DISTINCT LANGUAGES',
    })
  })
})
