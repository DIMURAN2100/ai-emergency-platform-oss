/**
 * 白名单采集 → 大模型分析 → 写入仓库 data/intel-analyzed/ → 可选 git push
 *
 * 用法：
 *   npm run collect:github                 # 采集+LLM分析，写本地 JSON
 *   npm run collect:github -- --limit 5    # 每源条数上限
 *   npm run collect:github -- --max 20     # 本轮最多分析条数（控 LLM 费用）
 *   npm run collect:github -- --push       # 写完后 git add/commit/push
 *   npm run collect:github -- --dry-run    # 只采集不调 LLM、不写文件
 *
 * 环境变量：LLM_API_KEY、LLM_BASE_URL、LLM_MODEL（见 .env.example）
 */

import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { analyzeIntelBatch } from '../src/lib/llm-analyze'
import { inferScope, normalizeUrl } from '../src/lib/intel-tagging'
import { detectLanguage } from '../src/lib/translate'

const prisma = new PrismaClient()
const OUT_DIR = join(process.cwd(), 'data', 'intel-analyzed')
const USER_AGENT =
  'LonggangAISecurityBot/1.0 (+https://longgang.gov.cn; 公开信息采集，遵守 robots 与限速)'

interface RawItem {
  title: string
  summary?: string
  sourceUrl: string
  sourcePlatform: string
  publishTime: string
  language: 'zh' | 'en'
  scope: string
  region?: string
  dataChannel: 'public_crawl'
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const hasFlag = (name: string) => process.argv.includes(`--${name}`)
const PER_SOURCE_LIMIT = Number(arg('limit') ?? 10)
const MAX_ITEMS = Number(arg('max') ?? 30)
const DRY_RUN = hasFlag('dry-run')
const DO_PUSH = hasFlag('push')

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

const AI_HINT =
  /ai|artificial intelligence|llm|model|agent|robot|drone|算法|人工智能|大模型|智能体|机器人|无人机|生成式/i

async function collectRaw(): Promise<RawItem[]> {
  const sources = await prisma.sourceSite.findMany({ where: { enabled: true }, orderBy: { name: 'asc' } })
  if (sources.length === 0) {
    throw new Error('没有启用的采集源，请先 seed 或在 /admin/sources 配置白名单。')
  }

  console.log(`开始采集 ${sources.length} 个白名单源（每源上限 ${PER_SOURCE_LIMIT}）…`)
  const collected: RawItem[] = []

  for (const source of sources) {
    try {
      const xml = await fetchWithTimeout(source.url)
      const entries = parseFeed(xml).slice(0, PER_SOURCE_LIMIT)
      let kept = 0
      for (const entry of entries) {
        const hay = `${entry.title} ${entry.summary ?? ''}`
        if (!AI_HINT.test(hay)) continue
        const language = (source.language === 'zh' ? 'zh' : detectLanguage(entry.title)) as 'zh' | 'en'
        collected.push({
          title: entry.title.slice(0, 480),
          summary: entry.summary?.slice(0, 1500),
          sourceUrl: normalizeUrl(entry.link),
          sourcePlatform: source.name,
          publishTime: entry.date ? new Date(entry.date).toISOString() : new Date().toISOString(),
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
      console.log(`  ✓ ${source.name}：保留 ${kept} 条`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误'
      await prisma.sourceSite.update({
        where: { id: source.id },
        data: { lastRunAt: new Date(), lastCount: 0, lastError: message },
      })
      console.warn(`  ✗ ${source.name}：${message}`)
    }
    await sleep(1200)
  }

  const unique = new Map<string, RawItem>()
  for (const item of collected) unique.set(item.sourceUrl, item)
  return [...unique.values()].slice(0, MAX_ITEMS)
}

function dayStamp(d = new Date()): string {
  return d.toISOString().slice(0, 10)
}

function writeBundle(
  rawItems: RawItem[],
  analyzed: Awaited<ReturnType<typeof analyzeIntelBatch>>,
): { jsonPath: string; mdPath: string; latestPath: string } {
  mkdirSync(OUT_DIR, { recursive: true })
  const day = dayStamp()
  const time = Math.floor(Date.now() / 1000)
  const jsonPath = join(OUT_DIR, `${day}_${time}.json`)
  const mdPath = join(OUT_DIR, `${day}_${time}.md`)

  const items = analyzed.map((row) => {
    const raw = rawItems.find((r) => r.sourceUrl === row.sourceUrl)!
    return {
      title: raw.title,
      summary: raw.summary ?? null,
      sourceUrl: raw.sourceUrl,
      sourcePlatform: raw.sourcePlatform,
      publishTime: raw.publishTime,
      language: raw.language,
      scope: raw.scope,
      dataChannel: raw.dataChannel,
      analyzedAt: row.analyzedAt,
      analyzedBy: 'llm',
      dimension: row.analysis.dimension,
      envDimension: row.analysis.envDimension,
      cultureFacet: row.analysis.cultureFacet,
      tags: row.analysis.tags,
      riskScore: row.analysis.riskScore,
      vulnId: row.analysis.vulnId ?? null,
      analysisSummary: row.analysis.analysisSummary,
      analysisReason: row.analysis.analysisReason,
    }
  })

  const bundle = {
    schemaVersion: 1,
    pipeline: 'collect → llm-analyze → github',
    generatedAt: new Date().toISOString(),
    model: process.env.LLM_MODEL ?? 'deepseek-chat',
    count: items.length,
    items,
  }

  writeFileSync(jsonPath, JSON.stringify(bundle, null, 2), 'utf8')

  const basename = `${day}_${time}`
  const latestPath = join(OUT_DIR, 'LATEST')
  writeFileSync(
    latestPath,
    `${JSON.stringify(
      {
        basename,
        json: `${basename}.json`,
        md: `${basename}.md`,
        generatedAt: bundle.generatedAt,
      },
      null,
      2,
    )}\n`,
    'utf8',
  )

  const mdLines = [
    `# AI 安全情报分析 · ${day}`,
    '',
    `- 生成时间：${bundle.generatedAt}`,
    `- 模型：${bundle.model}`,
    `- 条数：${bundle.count}`,
    '',
    '## 条目',
    '',
  ]
  for (const item of items) {
    mdLines.push(`### ${item.analysisSummary || item.title}`)
    mdLines.push('')
    mdLines.push(`- 原文：[${item.title}](${item.sourceUrl})`)
    mdLines.push(`- 来源：${item.sourcePlatform}`)
    mdLines.push(`- 风险分：${item.riskScore}`)
    mdLines.push(`- 主轴：\`${item.dimension}\` · 副轴：${item.envDimension.map((e) => `\`${e}\``).join(', ')}`)
    if (item.tags.length) mdLines.push(`- 标签：${item.tags.join('、')}`)
    mdLines.push(`- 依据：${item.analysisReason}`)
    mdLines.push('')
  }
  writeFileSync(mdPath, mdLines.join('\n'), 'utf8')

  return { jsonPath, mdPath, latestPath }
}

function gitPush(paths: string[]) {
  const rel = paths.map((p) => p.replace(/\\/g, '/'))
  try {
    execSync('git rev-parse --is-inside-work-tree', { stdio: 'pipe' })
  } catch {
    throw new Error('当前目录不是 git 仓库。请先 git init 并关联 GitHub remote 后再使用 --push。')
  }

  for (const p of rel) {
    execSync(`git add -- "${p}"`, { stdio: 'inherit' })
  }
  const msg = `chore(intel): LLM 分析情报 ${dayStamp()}`
  try {
    execSync(`git commit -m "${msg}"`, { stdio: 'inherit' })
  } catch {
    console.log('没有新变更可提交（可能文件已提交过）。')
    return
  }
  execSync('git push', { stdio: 'inherit' })
  console.log('已推送到 GitHub remote。')
}

async function main() {
  const rawItems = await collectRaw()
  console.log(`待分析 ${rawItems.length} 条（上限 --max ${MAX_ITEMS}）。`)

  if (rawItems.length === 0) {
    console.log('无条目，结束。')
    return
  }

  if (DRY_RUN) {
    console.log(JSON.stringify(rawItems.slice(0, 3), null, 2))
    console.log('（dry-run：未调用 LLM，未写文件）')
    return
  }

  console.log('调用大模型分析…')
  const analyzed = await analyzeIntelBatch(rawItems, {
    onProgress: (done, total, title) => {
      console.log(`  [${done}/${total}] ${title.slice(0, 60)}`)
    },
  })

  const { jsonPath, mdPath, latestPath } = writeBundle(rawItems, analyzed)
  console.log(`已写入：\n  ${jsonPath}\n  ${mdPath}\n  ${latestPath}`)

  if (DO_PUSH) {
    gitPush([jsonPath, mdPath, latestPath])
  } else {
    console.log('未推送。确认内容后执行：')
    console.log(
      `  git add data/intel-analyzed && git commit -m "chore(intel): LLM 分析情报" && git push origin HEAD:main`,
    )
    console.log('或下次加参数：npm run collect:github -- --push')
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
