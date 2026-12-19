/**
 * 为 data/intel-raw 最新包（或指定文件）抓取网页正文，写入 rawBody / materialLinks / bodyFetch。
 *
 *   npm run collect:bodies
 *   npm run collect:bodies -- --file data/intel-raw/xxx.json
 *   npm run collect:bodies -- --skip-ok
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT_DIR = join(process.cwd(), 'data', 'intel-raw')
const USER_AGENT =
  'LonggangAISecurityBot/1.0 (+https://longgang.gov.cn; public article fetcher; respect robots)'
const MAX_BODY_CHARS = 12000

interface RawItem {
  title?: string
  summary?: string
  sourceUrl: string
  materialLinks?: string[]
  rawBody?: string
  rawBodyStatus?: 'ok' | 'failed' | 'skipped'
  rawBodyError?: string | null
  [key: string]: unknown
}

interface RawPack {
  schemaVersion?: number
  stage?: string
  generatedAt?: string
  count?: number
  bodyFetch?: { ok: number; failed: number; skipped: number }
  items: RawItem[]
  [key: string]: unknown
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const hasFlag = (name: string) => process.argv.includes(`--${name}`)
const SKIP_OK = hasFlag('skip-ok')
const FILE_ARG = arg('file')

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function latestRawFile(): string {
  const files = readdirSync(OUT_DIR)
    .filter((name) => name.endsWith('.json') && !name.startsWith('search-supplement_'))
    .sort()
  if (files.length === 0) throw new Error(`未找到 raw 包：${OUT_DIR}`)
  return join(OUT_DIR, files[files.length - 1]!)
}

function htmlToText(html: string): string {
  let text = html
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ')
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ')
  text = text.replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
  text = text.replace(/<!--[\s\S]*?-->/g, ' ')
  const article =
    /<article[\s>]([\s\S]*?)<\/article>/i.exec(text)?.[1] ||
    /<main[\s>]([\s\S]*?)<\/main>/i.exec(text)?.[1] ||
    /<body[\s>]([\s\S]*?)<\/body>/i.exec(text)?.[1] ||
    text
  return article
    .replace(/<\/(p|div|h[1-6]|li|br|tr|section|header|footer)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

async function fetchPage(url: string, timeoutMs = 20000): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const contentType = response.headers.get('content-type') || ''
    const buf = await response.text()
    if (/application\/pdf/i.test(contentType) || url.toLowerCase().endsWith('.pdf')) {
      return buf.slice(0, 200) // PDF binary not useful as text; mark via short content
    }
    return buf
  } finally {
    clearTimeout(timer)
  }
}

function ensureMaterialLinks(item: RawItem): string[] {
  const links = new Set<string>()
  if (item.sourceUrl) links.add(item.sourceUrl)
  for (const link of item.materialLinks || []) {
    if (typeof link === 'string' && /^https?:\/\//i.test(link)) links.add(link)
  }
  return [...links].slice(0, 10)
}

async function main() {
  const file = FILE_ARG ? join(process.cwd(), FILE_ARG) : latestRawFile()
  const pack = JSON.parse(readFileSync(file, 'utf8')) as RawPack
  if (!Array.isArray(pack.items)) throw new Error('raw 包缺少 items[]')

  let ok = 0
  let failed = 0
  let skipped = 0

  console.log(`正文抓取：${file}（共 ${pack.items.length} 条，skip-ok=${SKIP_OK}）`)

  for (let i = 0; i < pack.items.length; i += 1) {
    const item = pack.items[i]!
    const url = item.sourceUrl
    if (!url || !/^https?:\/\//i.test(url)) {
      item.rawBodyStatus = 'failed'
      item.rawBodyError = 'invalid sourceUrl'
      item.materialLinks = ensureMaterialLinks(item)
      failed += 1
      continue
    }

    if (SKIP_OK && item.rawBodyStatus === 'ok' && item.rawBody) {
      item.materialLinks = ensureMaterialLinks(item)
      skipped += 1
      continue
    }

    try {
      const html = await fetchPage(url)
      const text = htmlToText(html)
      if (text.length < 80) throw new Error(`extracted text too short (${text.length})`)
      item.rawBody = text.slice(0, MAX_BODY_CHARS)
      item.rawBodyStatus = 'ok'
      item.rawBodyError = null
      item.materialLinks = ensureMaterialLinks(item)
      ok += 1
      console.log(`  ✓ [${i + 1}/${pack.items.length}] ${url.slice(0, 90)}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      item.rawBodyStatus = 'failed'
      item.rawBodyError = message
      item.materialLinks = ensureMaterialLinks(item)
      failed += 1
      console.warn(`  ✗ [${i + 1}/${pack.items.length}] ${url.slice(0, 90)}：${message}`)
    }
    await sleep(800)
  }

  pack.bodyFetch = { ok, failed, skipped }
  pack.count = pack.items.length
  writeFileSync(file, JSON.stringify(pack, null, 2), 'utf8')
  console.log(`正文抓取完成：ok=${ok} failed=${failed} skipped=${skipped}`)
  console.log(`已回写：${file}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
