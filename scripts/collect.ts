/**
 * 白名单公开源采集 → 粗打标 → 推送到平台 /api/intel/ingest。
 * 推送失败时写入 intel-inbox/*.json 作为兜底，由 scripts/import-inbox.ts 补采。
 *
 * 用法：
 *   npm run collect                 # 采集全部启用的白名单源
 *   npm run collect -- --limit 20   # 限制每源条数
 *   npm run collect -- --dry-run    # 只打印不推送
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { inferScope, normalizeUrl, tagIntel } from '../src/lib/intel-tagging'
import { detectLanguage } from '../src/lib/translate'

const prisma = new PrismaClient()
const INBOX_DIR = join(process.cwd(), 'intel-inbox')
const USER_AGENT =
  'LonggangAISecurityBot/1.0 (+https://longgang.gov.cn; 公开信息采集，遵守 robots 与限速)'

interface CollectedItem {
  title: string
  summary?: string
  sourceUrl: string
  sourcePlatform: string
  publishTime: string
  language: 'zh' | 'en'
  dimension: string
  envDimension: string[]
  cultureFacet: string[]
  tags: string[]
  scope: string
  riskScore: number
  vulnId?: string
  dataChannel: 'public_crawl'
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const hasFlag = (name: string) => process.argv.includes(`--${name}`)
const PER_SOURCE_LIMIT = Number(arg('limit') ?? 15)
const DRY_RUN = hasFlag('dry-run')

function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function pickTag(block: string, tags: string[]): string | undefined {
  for (const tag of tags) {
    const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(block)
    if (match?.[1]) return decodeEntities(match[1])
    const selfClosing = new RegExp(`<${tag}[^>]*href=["']([^"']+)["'][^>]*/?>`, 'i').exec(block)
    if (selfClosing?.[1]) return selfClosing[1].trim()
  }
  return undefined
}

/** 轻量 RSS / Atom 解析：只取标题、链接、摘要、时间，避免引入额外依赖 */
function parseFeed(xml: string): Array<{ title: string; link: string; summary?: string; date?: string }> {
  const blocks = [
    ...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi),
  ].map((match) => match[0])

  const results: Array<{ title: string; link: string; summary?: string; date?: string }> = []
  for (const block of blocks) {
    const title = pickTag(block, ['title'])
    const link = pickTag(block, ['link', 'guid'])
    if (!title || !link || !/^https?:\/\//i.test(link)) continue
    results.push({
      title,
      link,
      summary: pickTag(block, ['description', 'summary', 'content:encoded', 'content']),
      date: pickTag(block, ['pubDate', 'published', 'updated', 'dc:date']),
    })
  }
  return results
}

async function fetchWithTimeout(url: string, timeoutMs = 15000): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/xml, */*' },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.text()
  } finally {
    clearTimeout(timer)
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function collectFromSource(source: {
  id: string
  name: string
  url: string
  scope: string
  language: string
}): Promise<CollectedItem[]> {
  const xml = await fetchWithTimeout(source.url)
  const entries = parseFeed(xml).slice(0, PER_SOURCE_LIMIT)

  const items: CollectedItem[] = []
  for (const entry of entries) {
    const tagging = tagIntel({ title: entry.title, summary: entry.summary })
    // 与 AI / 机器人安全无关的条目直接丢弃，避免大屏噪音
    if (tagging.riskScore < 30) continue

    const language = (source.language === 'zh' ? 'zh' : detectLanguage(entry.title)) as 'zh' | 'en'
    items.push({
      title: entry.title.slice(0, 480),
      summary: entry.summary?.slice(0, 1500),
      sourceUrl: normalizeUrl(entry.link),
      sourcePlatform: source.name,
      publishTime: entry.date ? new Date(entry.date).toISOString() : new Date().toISOString(),
      language,
      dimension: tagging.dimension,
      envDimension: tagging.envDimension,
      cultureFacet: tagging.cultureFacet,
      tags: tagging.tags,
      scope: source.scope || inferScope(entry.link, language),
      riskScore: tagging.riskScore,
      vulnId: tagging.vulnId ?? undefined,
      dataChannel: 'public_crawl',
    })
  }
  return items
}

async function pushToPlatform(items: CollectedItem[]): Promise<{ ok: boolean; detail: string }> {
  const endpoint = process.env.INGEST_ENDPOINT ?? 'http://localhost:3000/api/intel/ingest'
  const token = process.env.INGEST_TOKEN
  if (!token) return { ok: false, detail: '缺少 INGEST_TOKEN 环境变量' }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ channel: 'public_crawl', items }),
    })
    const text = await response.text()
    if (!response.ok) return { ok: false, detail: `HTTP ${response.status} ${text.slice(0, 300)}` }
    return { ok: true, detail: text.slice(0, 300) }
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : '未知网络错误' }
  }
}

function writeInbox(items: CollectedItem[], reason: string): string {
  mkdirSync(INBOX_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = join(INBOX_DIR, `${stamp}.json`)
  writeFileSync(
    file,
    JSON.stringify({ generatedAt: new Date().toISOString(), reason, channel: 'public_crawl', items }, null, 2),
    'utf8',
  )
  return file
}

async function main() {
  const sources = await prisma.sourceSite.findMany({ where: { enabled: true }, orderBy: { name: 'asc' } })
  if (sources.length === 0) {
    console.log('没有启用的采集源，请先在 /admin/sources 配置白名单。')
    return
  }

  console.log(`开始采集 ${sources.length} 个白名单源（每源上限 ${PER_SOURCE_LIMIT} 条）…`)
  const collected: CollectedItem[] = []

  for (const source of sources) {
    try {
      const items = await collectFromSource(source)
      collected.push(...items)
      await prisma.sourceSite.update({
        where: { id: source.id },
        data: { lastRunAt: new Date(), lastCount: items.length, lastError: null },
      })
      console.log(`  ✓ ${source.name}：${items.length} 条`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      await prisma.sourceSite.update({
        where: { id: source.id },
        data: { lastRunAt: new Date(), lastCount: 0, lastError: message },
      })
      console.warn(`  ✗ ${source.name}：${message}`)
    }
    // 限速：对公开站点保持克制
    await sleep(1200)
  }

  // URL 去重
  const unique = new Map<string, CollectedItem>()
  for (const item of collected) unique.set(item.sourceUrl, item)
  const items = [...unique.values()]

  console.log(`共采集到 ${items.length} 条安全相关条目。`)
  if (items.length === 0) return

  if (DRY_RUN) {
    console.log(JSON.stringify(items.slice(0, 5), null, 2))
    console.log('（dry-run：未推送）')
    return
  }

  const pushed = await pushToPlatform(items)
  if (pushed.ok) {
    console.log(`推送成功：${pushed.detail}`)
  } else {
    const file = writeInbox(items, pushed.detail)
    console.warn(`推送失败（${pushed.detail}），已写入兜底文件：${file}`)
    console.warn('请提交 intel-inbox/ 到仓库，或在平台可达时运行 npm run import:inbox 补采。')
    process.exitCode = 2
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
