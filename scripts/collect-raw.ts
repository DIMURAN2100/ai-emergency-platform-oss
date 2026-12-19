/**
 * 仅采集白名单 RSS，写入 data/intel-raw/（不做 LLM、不推平台）。
 * 供 Cursor Automation：Agent 读原始包 → 分析 → 写 analyzed → push → ingest。
 *
 *   npm run collect:raw
 *   npm run collect:raw -- --limit 8 --max 20
 *   npm run collect:raw -- --dry-run
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { inferScope, normalizeUrl } from '../src/lib/intel-tagging'
import { detectLanguage } from '../src/lib/translate'

const prisma = new PrismaClient()
const OUT_DIR = join(process.cwd(), 'data', 'intel-raw')
const USER_AGENT =
  'LonggangAISecurityBot/1.0 (+https://longgang.gov.cn; public RSS collector; respect robots)'

interface RawItem {
  title: string
  summary?: string
  sourceUrl: string
  sourcePlatform: string
  publishTime: string
  publishTimeReliable: boolean
  language: 'zh' | 'en'
  scope: string
  dataChannel: 'public_crawl'
}

interface SourceHealth {
  name: string
  scope: string
  acceptedCount: number
  error: string | null
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const hasFlag = (name: string) => process.argv.includes(`--${name}`)
const PER_SOURCE_LIMIT = Number(arg('limit') ?? 10)
const MAX_ITEMS = Number(arg('max') ?? 30)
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

function parseFeed(xml: string): Array<{ title: string; link: string; summary?: string; date?: string }> {
  const blocks = [
    ...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi),
    ...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi),
  ].map((match) => match[0])

  const results: Array<{ title: string; link: string; summary?: string; date?: string }> = []
  for (const block of blocks) {
    const title = pickTag(block, ['title'])
    // 部分政务 RSS（如深圳发改委）用 <url> 而非 <link>
    const link = pickTag(block, ['link', 'url', 'guid', 'id'])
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

/** Global sources: word-boundary aware; focus on AI/robot/LLM security signals. */
const AI_HINT_GLOBAL =
  /(?:\bai\b|a\.i\.|artificial intelligence|\bllms?\b|large language models?|foundation models?|agentic|\bai[- ]agents?|\brobots?\b|robotics|\bdrones?\b|generative ai|\bgenai\b|machine learning|prompt injection|jailbreak|red[- ]teaming|AI Act|NIS2|ENISA|Cyber Resilience|GPAI|general[- ]purpose AI|算法|人工智能|大模型|智能体|机器人|无人机|生成式|机器学习|具身)/i

/**
 * Domestic: keep AI/robot + 治理/政策/网安信号，避免只剩境外稿。
 * 含深度伪造、备案、拟人化等国内高频治理词。
 */
const AI_HINT_DOMESTIC =
  /(?:\bai\b|artificial intelligence|\bllms?\b|agentic|\brobots?\b|mcp|算法|人工智能|大模型|智能体|机器人|无人机|生成式|具身|拟人化|深度伪造|换脸|deepfake|越狱|提示注入|数据投毒|供应链|开源模型|网安|网络安全|数据安全|信息安全|安全评估|算法备案|备案|合规|监管|治理|工信|网信|反诈|应急|漏洞|威胁情报|产业|专项资金|低空)/i

function matchesHint(scope: string, text: string): boolean {
  // 本地源少且多为政策通知：不做关键词预筛，留给研判阶段清洗
  if (scope === 'local') return true
  if (scope === 'domestic') return AI_HINT_DOMESTIC.test(text)
  return AI_HINT_GLOBAL.test(text)
}

/**
 * 保底配额：先锁定本地/国内下限，剩余优先给全球，避免国内源暴涨后挤光境外稿。
 * 国内目标约 35%（至少 10），本地至少 2；全球尽量不低于 40%。
 */
function selectByScopeQuota(items: RawItem[], max: number): { kept: RawItem[]; droppedAtCollect: number } {
  const buckets: Record<string, RawItem[]> = { local: [], domestic: [], global: [], other: [] }
  for (const item of items) {
    const key = item.scope === 'local' || item.scope === 'domestic' || item.scope === 'global' ? item.scope : 'other'
    buckets[key].push(item)
  }

  const localFloor = Math.min(buckets.local.length, Math.max(2, Math.floor(max * 0.08)))
  const domesticFloor = Math.min(buckets.domestic.length, Math.max(10, Math.floor(max * 0.35)))
  const globalFloor = Math.min(buckets.global.length, Math.max(12, Math.floor(max * 0.4)))
  const kept: RawItem[] = []
  const take = (key: keyof typeof buckets, n: number) => {
    while (n > 0 && buckets[key].length > 0 && kept.length < max) {
      kept.push(buckets[key].shift()!)
      n -= 1
    }
  }

  take('local', localFloor)
  take('domestic', domesticFloor)
  take('global', globalFloor)
  // 余量：全球 → 国内 → 本地 → other
  for (const key of ['global', 'domestic', 'local', 'other'] as const) {
    take(key, buckets[key].length)
    if (kept.length >= max) break
  }
  return { kept, droppedAtCollect: Math.max(0, items.length - kept.length) }
}

function byScopeCount(items: RawItem[]) {
  const out = { local: 0, domestic: 0, global: 0, other: 0 }
  for (const item of items) {
    if (item.scope === 'local') out.local += 1
    else if (item.scope === 'domestic') out.domestic += 1
    else if (item.scope === 'global') out.global += 1
    else out.other += 1
  }
  return out
}

async function main() {
  const sources = await prisma.sourceSite.findMany({ where: { enabled: true }, orderBy: { name: 'asc' } })
  if (sources.length === 0) {
    throw new Error('没有启用的采集源，请先 npm run db:seed 或在 /admin/sources 配置。')
  }

  console.log(`开始采集 ${sources.length} 个源（每源 ${PER_SOURCE_LIMIT}，总上限 ${MAX_ITEMS}）…`)
  const collected: RawItem[] = []
  const sourceHealth: SourceHealth[] = []

  for (const source of sources) {
    const scope = source.scope || 'global'
    try {
      const xml = await fetchWithTimeout(source.url)
      const entries = parseFeed(xml).slice(0, PER_SOURCE_LIMIT)
      let kept = 0
      for (const entry of entries) {
        if (!matchesHint(scope, `${entry.title} ${entry.summary ?? ''}`)) continue
        const language = (source.language === 'zh' ? 'zh' : detectLanguage(entry.title)) as 'zh' | 'en'
        const publishTimeReliable = Boolean(entry.date)
        collected.push({
          title: entry.title.slice(0, 480),
          summary: entry.summary?.slice(0, 1500),
          sourceUrl: normalizeUrl(entry.link),
          sourcePlatform: source.name,
          publishTime: entry.date ? new Date(entry.date).toISOString() : new Date().toISOString(),
          publishTimeReliable,
          language,
          scope: source.scope || inferScope(entry.link, language),
          dataChannel: 'public_crawl',
        })
        kept += 1
      }
      await prisma.sourceSite.update({
        where: { id: source.id },
        data: { lastRunAt: new Date(), lastCount: kept, lastError: null },
      })
      sourceHealth.push({ name: source.name, scope, acceptedCount: kept, error: null })
      console.log(`  ✓ ${source.name}：${kept} 条`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      await prisma.sourceSite.update({
        where: { id: source.id },
        data: { lastRunAt: new Date(), lastCount: 0, lastError: message },
      })
      sourceHealth.push({ name: source.name, scope, acceptedCount: 0, error: message })
      console.warn(`  ✗ ${source.name}：${message}`)
    }
    await sleep(1200)
  }

  const unique = new Map<string, RawItem>()
  for (const item of collected) unique.set(item.sourceUrl, item)
  const uniqueItems = [...unique.values()]
  const { kept: items, droppedAtCollect } = selectByScopeQuota(uniqueItems, MAX_ITEMS)
  const byScope = byScopeCount(items)

  if (DRY_RUN) {
    console.log(JSON.stringify({ count: items.length, byScope, sample: items.slice(0, 3) }, null, 2))
    return
  }

  mkdirSync(OUT_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = join(OUT_DIR, `${stamp}.json`)
  writeFileSync(
    file,
    JSON.stringify(
      {
        schemaVersion: 1,
        stage: 'raw',
        generatedAt: new Date().toISOString(),
        count: items.length,
        byScope,
        droppedAtCollect,
        maxAgeApplied: null,
        sourceHealth,
        items,
      },
      null,
      2,
    ),
    'utf8',
  )
  console.log(`已写入原始采集包：${file}`)
  console.log(`byScope=${JSON.stringify(byScope)} droppedAtCollect=${droppedAtCollect}`)
  console.log('下一步：由 Automation Agent 分析后写入 data/intel-analyzed/，再 push + ingest。')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
